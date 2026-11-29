import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, it, vi } from 'vitest';
import { callVisionChatCompletionWithMeta } from '@/lib/ai/openai-compat';
import { flushDiagnostics, logDiagnostic, observeApi } from '@/lib/server-diagnostics';

it('prints AI timeout diagnostics immediately and persists the same sanitized lines in a batch', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-diagnostics-'));
  const file = path.join(dir, 'log.txt');
  vi.useFakeTimers();
  vi.stubEnv('OPENCALORY_LOG_FILE', file);
  vi.stubEnv('AI_BASE_URL', 'https://private-provider.example/v1');
  vi.stubEnv('AI_MODEL', 'fixture-model');
  vi.stubEnv('AI_API_KEY', 'fixture-secret-key');
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new DOMException('private timeout text', 'TimeoutError')));
  const live = vi.spyOn(console, 'log').mockImplementation(() => {});
  try {
    const rejected = expect(callVisionChatCompletionWithMeta([{ role: 'user', content: 'private prompt' }])).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(5000);
    await rejected;
    expect(fs.existsSync(file)).toBe(false);
    const liveLines = live.mock.calls.map(([line]) => line);
    expect(liveLines).toContainEqual(expect.stringContaining('"outcome":"timeout"'));
    await vi.advanceTimersByTimeAsync(30_000);
    const text = fs.readFileSync(file, 'utf8');
    expect(text.trimEnd().split('\n')).toEqual(liveLines);
    expect(live).toHaveBeenCalledTimes(liveLines.length);
    expect(text).not.toMatch(/private timeout text|private prompt|private-provider|fixture-secret-key/);
    expect(text.trim().split('\n').map(line => JSON.parse(line))).toContainEqual(expect.objectContaining({
      component: 'ai_provider', outcome: 'timeout', phase: 'completion', elapsedMs: expect.any(Number),
    }));
  } finally {
    flushDiagnostics();
    live.mockRestore();
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

it('skips fast successful polls and reserves bounded buffer space for failures', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-diagnostics-'));
  const file = path.join(dir, 'log.txt');
  vi.useFakeTimers();
  vi.stubEnv('OPENCALORY_LOG_FILE', file);
  try {
    const poll = observeApi('sync_read', async () => new Response(null, { status: 204 }));
    const live = vi.spyOn(console, 'log').mockImplementation(() => {});
    for (let i = 0; i < 15; i++) {
      await poll();
      await vi.advanceTimersByTimeAsync(4000);
    }
    expect(live).not.toHaveBeenCalled();
    expect(fs.existsSync(file)).toBe(false);
    for (let i = 0; i < 1000; i++) logDiagnostic('server', { event: 'fixture' });
    logDiagnostic('api', { status: 503 }, true);
    expect(fs.existsSync(file)).toBe(false);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(fs.statSync(file).size).toBeLessThanOrEqual(64 * 1024);
    const text = fs.readFileSync(file, 'utf8');
    expect(text).toContain('"status":503');
    expect(text).toContain('"event":"buffer_overflow"');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fs.readFileSync(file, 'utf8')).toBe(text);
  } finally {
    flushDiagnostics();
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
