import { logDiagnostic, transportCode, type GarminDecodeReason, type GarminTimestampShape } from '../server-diagnostics';

export interface GarminSyncStage {
  stage: 'registry' | 'claim' | 'read_saved_key' | 'token_exchange' | 'token_decode' | 'weight_lookup' | 'weight_decode' | 'activity_lookup' | 'verify_connection' | 'import_weights' | 'save_sync_status';
  upstreamStatus?: number;
  transportCode?: ReturnType<typeof transportCode>;
  decodeReason?: GarminDecodeReason;
  timestampShape?: GarminTimestampShape;
}

type GarminSyncEvent = { attempt: string; trigger: 'manual' | 'scheduled' } & (
  { event: 'started' } |
  { event: 'succeeded'; elapsedMs: number } |
  ({ event: 'failed'; elapsedMs: number; status: number } & GarminSyncStage)
);

export { transportCode as garminTransportCode };

export function logGarminSync(event: GarminSyncEvent): void {
  logDiagnostic('garmin_sync', event, event.event === 'failed');
}
