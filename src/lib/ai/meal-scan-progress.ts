import type { AiDraftItem } from '@/stores/logger-store';

export const MEAL_SCAN_STREAM = 'application/x-ndjson';
export const MEAL_SCAN_TEXT_START_MS = 60_000;
export const MEAL_SCAN_PHOTO_START_MS = 120_000;
export const MEAL_SCAN_IDLE_MS = 45_000;

export type MealScanPhase = 'waiting_for_ai' | 'provider_connected' | 'buffered_response' | 'receiving_output' | 'preparing_review';

interface AiProgressResult<T> {
  status: number;
  data: T & { code?: string; error?: string };
}

export function readMealScanResult(
  response: Response,
  onProgress: (phase: MealScanPhase, chunks?: number) => void,
  onStreamActivity: () => void
) {
  return readAiProgressResult<{ items?: Partial<AiDraftItem>[] }>(response, onProgress, onStreamActivity, 'meal scan');
}

export async function readAiProgressResult<T>(
  response: Response,
  onProgress: (phase: MealScanPhase, chunks?: number) => void,
  onStreamActivity: () => void,
  operation: string,
): Promise<AiProgressResult<T>> {
  if (!response.headers?.get('content-type')?.startsWith(MEAL_SCAN_STREAM) || !response.body) {
    return { status: response.status, data: await response.json().catch(() => ({})) ?? {} };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) throw new Error(`The ${operation} connection closed before the result arrived.`);
      onStreamActivity();
      pending += decoder.decode(value, { stream: true });
      let end: number;
      while ((end = pending.indexOf('\n')) >= 0) {
        const line = pending.slice(0, end);
        pending = pending.slice(end + 1);
        const event = JSON.parse(line);
        if (['waiting_for_ai', 'provider_connected', 'buffered_response', 'receiving_output', 'preparing_review'].includes(event.phase)) {
          onProgress(event.phase, event.chunks);
        } else if (typeof event.status === 'number' && event.data) {
          return { status: event.status, data: event.data };
        }
      }
    }
  } finally {
    // Release the stream even when the consumer stops on the terminal event.
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
