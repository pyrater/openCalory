import type { MealScanPhase } from '@/lib/ai/meal-scan-progress';
import { observeApi } from '@/lib/server-diagnostics';
import { NextResponse } from 'next/server';
import { getServerAiConfig, callVisionChatCompletion, AiServiceError, AiDeadlineError } from '@/lib/ai/openai-compat';
import { parseAiJsonResponse, AiMealScanResponseSchema } from '@/lib/ai/schemas';
import { enrichMealItemsWithStaples } from '@/lib/foods/staples-search';
import { NO_STORE_HEADERS, requireSyncAuth } from '@/lib/auth/sync-auth';

import { withAiProgressStream } from '@/lib/ai/progress-response';
import { readAiObjectBody } from '@/lib/ai/request-body';

// Allow the app deadline to respond before a managed host stops the route.
export const maxDuration = 300;

async function postHandler(request: Request, progress?: (phase: MealScanPhase, chunks?: number) => void, streamSignal?: AbortSignal) {
  const authError = requireSyncAuth(request);
  if (authError) return authError;

  const parsedBody = await readAiObjectBody(request);
  if (parsedBody.error) return parsedBody.error;
  const { body } = parsedBody;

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

  const signal = streamSignal ? AbortSignal.any([request.signal, streamSignal]) : request.signal;
  let lastUpdate = -Infinity;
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

    progress?.('waiting_for_ai');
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
        signal,
        onOutput: progress ? event => {
          if (event.kind === 'headers') {
            lastUpdate = -Infinity;
            progress?.(event.streaming ? 'provider_connected' : 'buffered_response');
          } else {
            if (performance.now() - lastUpdate >= 500) {
              lastUpdate = performance.now();
              progress?.('receiving_output', event.chunks);
            }
          }
        } : undefined,
        // Do not share a provider request tied to another scan's cancellation.
        enableCache: false,
      }
    );

    signal.throwIfAborted();
    progress?.('preparing_review');
    const parsed = parseAiJsonResponse(rawAiOutput, AiMealScanResponseSchema);
    const enrichedItems = await enrichMealItemsWithStaples(parsed.items);
    signal.throwIfAborted();
    return NextResponse.json({ items: enrichedItems }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err: unknown) {
    if (err instanceof AiServiceError) {
      return NextResponse.json(
        err instanceof AiDeadlineError
          ? { code: 'meal_scan_timeout', reason: err.reason, error: err.message }
          : { error: err.message },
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

export const POST = withAiProgressStream(observeApi('ai_meal_scan', postHandler, true));
