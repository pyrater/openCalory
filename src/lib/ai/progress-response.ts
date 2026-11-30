import { NO_STORE_HEADERS } from '@/lib/auth/sync-auth';
import { MEAL_SCAN_STREAM, type MealScanPhase } from './meal-scan-progress';

type RunAiRequest = (
  request: Request,
  progress?: (phase: MealScanPhase, chunks?: number) => void,
  streamSignal?: AbortSignal,
) => Promise<Response>;

export function withAiProgressStream(run: RunAiRequest) {
  return (request: Request): Promise<Response> => {
    if (request.headers.get('accept') !== MEAL_SCAN_STREAM) return run(request);

    const cancel = new AbortController();
    const encoder = new TextEncoder();
    // Preserve normal HTTP statuses for auth and validation before streaming begins.
    return new Promise<Response>((resolve, reject) => {
      let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
      let heartbeat: ReturnType<typeof setInterval> | undefined;
      const send = (event: object) => {
        if (!cancel.signal.aborted) controller?.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      void run(request, (phase, chunks) => {
        if (!controller) {
          const stream = new ReadableStream<Uint8Array>({
            start(writer) { controller = writer; },
            cancel() { clearInterval(heartbeat); cancel.abort(); },
          });
          // Transport keepalives do not count as model output.
          heartbeat = setInterval(() => {
            if ((controller?.desiredSize ?? 0) > 0) send({ heartbeat: true });
          }, 15_000);
          resolve(new Response(stream, { headers: {
            ...NO_STORE_HEADERS,
            'Content-Type': MEAL_SCAN_STREAM,
            'X-Accel-Buffering': 'no',
          } }));
        }
        send({ phase, chunks });
      }, cancel.signal).then(async response => {
        if (!controller) return resolve(response);
        if (cancel.signal.aborted) return;
        send({ status: response.status, data: await response.json() });
        if (!cancel.signal.aborted) controller.close();
      }).catch(error => {
        if (!controller) reject(error);
        else if (!cancel.signal.aborted) controller.error(error);
      }).finally(() => clearInterval(heartbeat));
    });
  };
}
