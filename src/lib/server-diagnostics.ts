import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { appendFileSync, closeSync, constants, lstatSync, openSync, renameSync } from 'node:fs';

export type Operation = 'ai_health' | 'ai_meal_scan' | 'ai_refine' | 'ai_label_ocr' | 'ai_meal_ideas' | 'sync_read' | 'sync_write' | 'profile' | 'auth_session' | 'auth_totp' | 'food_lookup' | 'weight' | 'garmin_settings' | 'garmin_workouts';
export type Failure = 'timeout' | 'cancelled' | 'connection' | 'credentials' | 'rate_limit' | 'upstream_error' | 'invalid_response' | 'unexpected';
const maxFileBytes = 1024 * 1024;
const maxQueueBytes = 64 * 1024;
const reservedBytes = 16 * 1024;
const flushMs = 30_000;
export type GarminDecodeReason = 'body_read_failed' | 'not_json' | 'range_shape' | 'incomplete_day' | 'history_limit' | 'calendar_date' | 'timestamp' | 'weight_above_kg_range' | 'weight_invalid' | 'invalid_row';
export type GarminTimestampShape = 'missing' | 'null' | 'number' | 'digit_string' | 'datetime_with_zone' | 'datetime_without_zone' | 'other_string' | 'other_type';
type Fields = { operation?: Operation; requestId?: string; attempt?: string; trigger?: 'manual' | 'scheduled'; stage?: string; phase?: 'ping' | 'completion' | 'model_output'; event?: string; outcome?: 'ok' | Failure; elapsedMs?: number; status?: number; upstreamStatus?: number; transportCode?: string; decodeReason?: GarminDecodeReason; timestampShape?: GarminTimestampShape; dropped?: number };
const scopeKey = Symbol.for('openCalory.diagnostics.scope');
const bufferKey = Symbol.for('openCalory.diagnostics.buffer');
type BufferState = { file: string; lines: string[]; size: number; dropped: number; timer?: ReturnType<typeof setTimeout>; exitHook: boolean };
const globalState = globalThis as typeof globalThis & { [scopeKey]?: AsyncLocalStorage<{ operation: Operation; requestId: string }>; [bufferKey]?: BufferState };
const scope = globalState[scopeKey] ??= new AsyncLocalStorage();

function encode(component: string, fields: Fields): string {
  // Only metadata fields are serialized. Never pass errors, headers, URLs or payloads.
  const { operation, requestId, attempt, trigger, stage, phase, event, outcome, elapsedMs, status, upstreamStatus, transportCode, decodeReason, timestampShape, dropped } = fields;
  return JSON.stringify({ time: new Date().toISOString(), component, operation, requestId, attempt, trigger, stage, phase, event, outcome, elapsedMs, status, upstreamStatus, transportCode, decodeReason, timestampShape, dropped }) + '\n';
}

export function flushDiagnostics(): void {
  const state = globalState[bufferKey];
  if (!state) return;
  clearTimeout(state.timer);
  state.timer = undefined;
  if (!state.lines.length && !state.dropped) return;
  if (state.dropped) {
    const overflow = encode('server', { event: 'buffer_overflow', dropped: state.dropped });
    console.log(overflow.trimEnd());
    state.lines.push(overflow);
  }
  const batch = state.lines.join('');
  state.lines = [];
  state.size = 0;
  state.dropped = 0;
  try {
    const stat = lstatSync(state.file, { throwIfNoEntry: false });
    if (stat && !stat.isFile()) throw new Error('Log destination is not a regular file');
    if (stat && stat.size + Buffer.byteLength(batch) > maxFileBytes) {
      for (let n = 2; n >= 0; n--) {
        const source = n ? `${state.file}.${n}` : state.file;
        try { renameSync(source, `${state.file}.${n + 1}`); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
      }
    }
    const fd = openSync(state.file, constants.O_APPEND | constants.O_CREAT | constants.O_WRONLY | (constants.O_NOFOLLOW ?? 0), 0o600);
    try { appendFileSync(fd, batch); }
    finally { closeSync(fd); }
  } catch {
    console.warn('[diagnostics] file unavailable; events were already printed to stdout');
  }
}

export function logDiagnostic(component: 'server' | 'api' | 'ai_provider' | 'garmin_sync', fields: Fields, important = false): void {
  const file = process.env.OPENCALORY_LOG_FILE || process.env.OPENCALORY_GARMIN_LOG_FILE;
  if (!file) return;
  const state = globalState[bufferKey] ??= { file, lines: [], size: 0, dropped: 0, exitHook: false };
  if (state.file !== file) { flushDiagnostics(); state.file = file; }
  if (!state.exitHook) {
    // Next's standalone server exits explicitly after its SIGTERM shutdown.
    process.once('exit', flushDiagnostics);
    state.exitHook = true;
  }
  const line = encode(component, { ...scope.getStore(), ...fields });
  console.log(line.trimEnd());
  const size = Buffer.byteLength(line);
  if (state.size + size <= maxQueueBytes - (important ? 0 : reservedBytes)) {
    state.lines.push(line);
    state.size += size;
  } else {
    state.dropped++;
  }
  if (!state.timer) {
    state.timer = setTimeout(flushDiagnostics, flushMs);
    state.timer.unref?.();
  }
}

export function observeApi<Args extends unknown[], R extends Response>(operation: Operation, run: (...args: Args) => Promise<R>, logSuccess = false) {
  return (...args: Args): Promise<R> => scope.run({ operation, requestId: randomUUID() }, async () => {
    const start = performance.now();
    try {
      const response = await run(...args);
      const elapsedMs = Math.round(performance.now() - start);
      // Do not log every successful background poll or typical unauthenticated probe.
      if (logSuccess || response.status >= 500 || response.status === 429 || elapsedMs >= 1500) {
        logDiagnostic('api', { event: 'completed', status: response.status, elapsedMs }, response.status >= 400);
      }
      return response;
    } catch (error) {
      logDiagnostic('api', { event: 'threw', outcome: 'unexpected', elapsedMs: Math.round(performance.now() - start) }, true);
      throw error;
    }
  });
}

export function classifyUpstream(status: number): Failure {
  if (status === 401 || status === 403) return 'credentials';
  if (status === 429) return 'rate_limit';
  if (status === 408 || status === 504) return 'timeout';
  return 'upstream_error';
}

const transportCodes = ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT', 'CERT_HAS_EXPIRED', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'SELF_SIGNED_CERT_IN_CHAIN', 'ERR_TLS_CERT_ALTNAME_INVALID'] as const;
export function transportCode(error: unknown): typeof transportCodes[number] | 'timeout' | 'other' {
  if (!error || typeof error !== 'object') return 'other';
  if ('name' in error && error.name === 'TimeoutError') return 'timeout';
  const cause = 'cause' in error ? error.cause : undefined;
  const code = cause && typeof cause === 'object' && 'code' in cause ? cause.code : undefined;
  return transportCodes.find(known => known === code) ?? 'other';
}
