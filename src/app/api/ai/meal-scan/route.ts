import { logDiagnostic, observeApi } from '@/lib/server-diagnostics';
import { NextResponse } from 'next/server';
import { getServerAiConfig, callVisionChatCompletion, AiServiceError } from '@/lib/ai/openai-compat';
import { parseAiJsonResponse, AiMealScanResponseSchema } from '@/lib/ai/schemas';
import { enrichMealItemsWithStaples } from '@/lib/foods/staples-search';
import { NO_STORE_HEADERS, requireSyncAuth } from '@/lib/auth/sync-auth';

import { MEAL_SCAN_STREAM, MEAL_SCAN_TIMEOUT_MS, type MealScanPhase } from '@/lib/ai/meal-scan-progress';

export const maxDuration = 70;

async function postHandler(request: Request, progress?: (phase: MealScanPhase, chunks?: number) => void, streamSignal?: AbortSignal) {
  const authError = requireSyncAuth(request);
  if (authError) return authError;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json(
      { error: 'Request body must be a JSON object' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const { imageDataUrl, contextPrompt } = body as {
    imageDataUrl?: string;
    contextPrompt?: string;
  };

  const trimmedImage = typeof imageDataUrl === 'string' ? imageDataUrl.trim() : '';
  const trimmedContext = typeof contextPrompt === 'string' ? contextPrompt.trim() : '';

  if (trimmedImage && !trimmedImage.startsWith('data:image/')) {
    return NextResponse.json(
      { error: 'Invalid imageDataUrl: must be a valid data:image/ base64 data URL' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  if (!trimmedImage && !trimmedContext) {
    return NextResponse.json(
      {
        error:
          'Missing meal input: provide a valid imageDataUrl (data:image/...) or a non-empty contextPrompt',
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const config = getServerAiConfig();
  if (!config.isConfigured) {
    return NextResponse.json(
      { error: 'AI service is not configured. Please set server environment variables.' },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const promptText = [
    'Output JSON immediately without extended thinking.',
    trimmedImage
      ? 'Decompose this meal image into non-overlapping whole-food/ingredient components (do NOT double-count composite dishes; split bun, patty, cheese, sauce, oils).'
      : 'Decompose this meal description into non-overlapping whole-food/ingredient components (do NOT double-count composite dishes; split bun, patty, cheese, sauce, oils).',
    trimmedContext
      ? trimmedImage
        ? `USER-PROVIDED MEAL DESCRIPTION (ground truth): "${trimmedContext}". Use this with the image for exact cuts, brands, hidden oils/sauces, prep methods, and stated weights.`
        : `USER-PROVIDED MEAL DESCRIPTION (ground truth): "${trimmedContext}". Estimate realistic portion weights in grams when not explicitly stated, and honor exact cuts, brands, hidden oils/sauces, prep methods, and stated weights.`
      : '',
    'Per component you MUST provide: name, grams (>0), per100g (calories, protein, carbs, fat, fiber in g), and microsPer100g (estimated per 100g for all applicable keys: sodiumMg, potassiumMg, calciumMg, ironMg, magnesiumMg, zincMg, vitaminAMcg, vitaminCMg, vitaminDMcg, vitaminB6Mg, vitaminB12Mcg, folateMcg, sugarG, addedSugarG, saturatedFatG, cholesterolMg, caffeineMg, alcoholG).',
    'ALWAYS include a populated microsPer100g object on every item with realistic non-zero estimates for its vitamins, minerals, and extended nutrients (sugarG, addedSugarG, saturatedFatG, cholesterolMg, caffeineMg, alcoholG); only omit individual keys whose value is 0.',
    'Return ONLY a compact JSON object with a top-level "items" array (NOT a bare array) matching this schema:',
    '{"items":[{"name":"Chicken Breast, Grilled","grams":150,"per100g":{"calories":165,"protein":31,"carbs":0,"fat":3.6,"fiber":0},"microsPer100g":{"sodiumMg":74,"potassiumMg":256,"calciumMg":15,"ironMg":1,"magnesiumMg":29,"zincMg":1,"vitaminB6Mg":0.6,"vitaminB12Mcg":0.3,"folateMcg":4,"saturatedFatG":1,"cholesterolMg":85}}]}',
  ]
    .filter(Boolean)
    .join('\n');

  // Bound the whole provider call, including retries and model failover.
  const deadline = AbortSignal.timeout(MEAL_SCAN_TIMEOUT_MS);
  const signal = AbortSignal.any([request.signal, deadline, ...(streamSignal ? [streamSignal] : [])]);
  const progressState: { phase: MealScanPhase } = { phase: 'waiting_for_ai' };
  let lastUpdate = -Infinity;
  const report = (next: MealScanPhase, chunks?: number) => {
    progressState.phase = next;
    progress?.(next, chunks);
  };
  try {
    const userContent = trimmedImage
      ? [
          { type: 'text', text: promptText },
          {
            type: 'image_url',
            image_url: {
              url: trimmedImage,
            },
          },
        ]
      : promptText;

    report('waiting_for_ai');
    const rawAiOutput = await callVisionChatCompletion(
      [
        {
          role: 'user',
          content: userContent,
        },
      ],
      {
        temperature: 0,
        maxTokens: 3200,
        timeoutMs: MEAL_SCAN_TIMEOUT_MS,
        signal,
        onOutput: progress ? event => {
          if (event.kind === 'headers') {
            lastUpdate = -Infinity;
            report(event.streaming ? 'provider_connected' : 'buffered_response');
          } else if (performance.now() - lastUpdate >= 500) {
            lastUpdate = performance.now();
            report('receiving_output', event.chunks);
          }
        } : undefined,
        // Do not share a provider request tied to another scan's cancellation.
        enableCache: false,
      }
    );

    report('preparing_review');
    const parsed = parseAiJsonResponse(rawAiOutput, AiMealScanResponseSchema);
    const enrichedItems = await enrichMealItemsWithStaples(parsed.items);
    return NextResponse.json({ items: enrichedItems }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err: unknown) {
    if (deadline.aborted && !request.signal.aborted) {
      const { phase } = progressState;
      logDiagnostic('ai_provider', { phase: 'model_output', stage: `${trimmedImage ? 'photo' : 'text'}_${phase}`, outcome: 'timeout' }, true);
      const error = phase === 'receiving_output'
        ? 'The AI started replying but did not finish within 60 seconds.'
        : phase === 'provider_connected' || phase === 'buffered_response'
          ? 'The AI service connected but sent no usable meal response within 60 seconds.'
          : trimmedImage
            ? 'No reply to the photo within 60 seconds. The model may be slow, or the endpoint may not accept images. Check your AI settings or log the meal manually.'
            : 'No reply from the AI service within 60 seconds.';
      return NextResponse.json(
        { code: 'meal_scan_timeout', error },
        { status: 504, headers: NO_STORE_HEADERS }
      );
    }
    if (err instanceof AiServiceError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.status, headers: NO_STORE_HEADERS }
      );
    }
    const message = err instanceof Error ? err.message : 'Failed to scan meal';
    return NextResponse.json(
      { error: message },
      { status: 422, headers: NO_STORE_HEADERS }
    );
  }
}

const runScan = observeApi('ai_meal_scan', postHandler, true);

export async function POST(request: Request): Promise<Response> {
  if (request.headers.get('accept') !== MEAL_SCAN_STREAM) return runScan(request);

  const cancel = new AbortController();
  const encoder = new TextEncoder();
  // Keep validation/auth errors as normal HTTP responses. Once the stream
  // starts, the terminal event carries the status, while diagnostics retain it.
  return new Promise<Response>((resolve, reject) => {
    let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
    const send = (event: object) => {
      if (cancel.signal.aborted) return;
      controller?.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
    };
    void runScan(request, (phase, chunks) => {
      if (!controller) {
        const stream = new ReadableStream<Uint8Array>({
          start(writer) { controller = writer; },
          cancel() { cancel.abort(); },
        });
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
    });
  });
}
