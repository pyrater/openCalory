export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.NEXT_PHASE === 'phase-production-build') return;
  const { syncDueGarminProfiles } = await import('./lib/auth/garmin-personal');
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try { await syncDueGarminProfiles(); }
    catch { /* Do not expose provider or local data in startup logs. */ }
    finally { running = false; }
  }, 60_000);
  timer.unref();
}
