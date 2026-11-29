import type { Instrumentation } from 'next';

export const onRequestError: Instrumentation.onRequestError = async () => {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { logDiagnostic } = await import('./lib/server-diagnostics');
  logDiagnostic('server', { event: 'request_error', outcome: 'unexpected' }, true);
};

export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.NEXT_PHASE === 'phase-production-build') return;
  const { syncDueGarminProfiles } = await import('./lib/auth/garmin-personal');
  const { logDiagnostic } = await import('./lib/server-diagnostics');
  logDiagnostic('server', { event: 'started' });
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try { await syncDueGarminProfiles(); }
    catch { logDiagnostic('server', { event: 'garmin_scheduler_failed', outcome: 'unexpected' }, true); }
    finally { running = false; }
  }, 60_000);
  timer.unref();
}
