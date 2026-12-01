import { logDiagnostic, observeApi } from '@/lib/server-diagnostics';
import { MEAL_SCAN_TEXT_START_MS, MEAL_SCAN_IDLE_MS, type MealScanPhase } from '@/lib/ai/meal-scan-progress';
import { withAiProgressStream } from '@/lib/ai/progress-response';
import { NextResponse } from 'next/server';
import {
  getServerAiConfig,
  callVisionChatCompletion,
  AiServiceError,
} from '@/lib/ai/openai-compat';
import {
  parseAiJsonResponse,
  AiMealIdeasResponseSchema,
  type AiMealIdea,
} from '@/lib/ai/schemas';
import { enrichMealItemsWithStaples } from '@/lib/foods/staples-search';
import { NO_STORE_HEADERS, requireSyncAuth } from '@/lib/auth/sync-auth';
import { MEAL_SLOTS } from '@/lib/pantry/model';
import { ONBOARDING_ALLERGY_PRESETS, ONBOARDING_DIETARY_PRESETS } from '@/lib/nutrition/onboarding';

function isFiniteNumber(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val);
}

function presetLabels(value: unknown, presets: readonly { id: string; label: string }[]): string {
  if (!Array.isArray(value)) return '';
  const selected = new Set(value.slice(0, 20));
  return presets.filter(({ id }) => selected.has(id)).map(({ label }) => label).join(', ');
}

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

  const { remaining, preferencePrompt, preference, planSlots, dietaryPreferences, allergies, dietaryNote } = body as {
    remaining?: unknown;
    preferencePrompt?: unknown;
    preference?: unknown;
    planSlots?: unknown;
    dietaryPreferences?: unknown;
    allergies?: unknown;
    dietaryNote?: unknown;
  };

  if (planSlots !== undefined && (!Array.isArray(planSlots) || !planSlots.length ||
    planSlots.length > MEAL_SLOTS.length || new Set(planSlots).size !== planSlots.length ||
    !planSlots.every(slot => MEAL_SLOTS.includes(slot)))) {
    return NextResponse.json({ error: 'Choose one or more distinct meal categories.' }, { status: 400, headers: NO_STORE_HEADERS });
  }

  if (!remaining || typeof remaining !== 'object' || Array.isArray(remaining)) {
    return NextResponse.json(
      { error: 'Missing or invalid remaining macros object' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const rem = remaining as Record<string, unknown>;
  if (
    !isFiniteNumber(rem.calories) ||
    !isFiniteNumber(rem.protein) ||
    !isFiniteNumber(rem.carbs) ||
    !isFiniteNumber(rem.fat) ||
    (rem.fiber !== undefined && rem.fiber !== null && !isFiniteNumber(rem.fiber))
  ) {
    return NextResponse.json(
      {
        error:
          'Invalid remaining macros: calories, protein, carbs, fat (and optional fiber) must be finite numbers',
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const safeRemaining = {
    calories: Math.max(0, Math.round(rem.calories)),
    protein: Math.max(0, Math.round(rem.protein * 10) / 10),
    carbs: Math.max(0, Math.round(rem.carbs * 10) / 10),
    fat: Math.max(0, Math.round(rem.fat * 10) / 10),
    fiber: isFiniteNumber(rem.fiber) ? Math.max(0, Math.round(rem.fiber * 10) / 10) : 0,
  };

  const rawPref =
    typeof preferencePrompt === 'string'
      ? preferencePrompt
      : typeof preference === 'string'
        ? preference
        : '';
  const trimmedPreference = rawPref.trim().slice(0, 4000);
  const eatingStyles = presetLabels(dietaryPreferences, ONBOARDING_DIETARY_PRESETS);
  const avoidIngredients = presetLabels(allergies, ONBOARDING_ALLERGY_PRESETS);
  const savedNote = typeof dietaryNote === 'string' ? dietaryNote.trim().slice(0, 140) : '';

  const config = getServerAiConfig();
  if (!config.isConfigured) {
    return NextResponse.json(
      { error: 'AI service is not configured. Please set server environment variables.' },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const promptText = [
    'Output JSON immediately without extended thinking.',
    Array.isArray(planSlots)
      ? `Generate exactly ${planSlots.length} practical meals in this order: ${planSlots.join(', ')}. The combined budget for these meals is ${safeRemaining.calories} kcal, ${safeRemaining.protein}g protein, ${safeRemaining.carbs}g carbs, ${safeRemaining.fat}g fat, ${safeRemaining.fiber}g fiber. Return an explicit slot field on each meal, using the exact requested category. When inventory is provided, prioritize those ingredients and keep extra purchases minimal.`
      : `Generate 3 to 4 practical, delicious whole-food and Filipino-friendly meal ideas tailored to fit this remaining daily macro budget: ${safeRemaining.calories} kcal, ${safeRemaining.protein}g protein, ${safeRemaining.carbs}g carbs, ${safeRemaining.fat}g fat, ${safeRemaining.fiber}g fiber.`,
    avoidIngredients ? `Saved ingredients to avoid: ${avoidIngredients}. Exclude these even if the pantry or request notes list them. Do not claim any meal is safe for allergies.` : '',
    eatingStyles ? `Saved eating styles: ${eatingStyles}.` : '',
    savedNote ? `Saved dietary note: ${savedNote}.` : '',
    trimmedPreference
      ? `USER PREFERENCE / PANTRY NOTES (honor closely): "${trimmedPreference}".`
      : 'Include a practical mix of high-protein lutong bahay / Filipino-friendly staples and quick whole-food meals that fit any saved dietary preferences.',
    'Decompose each meal idea into non-overlapping whole-food/ingredient components with realistic gram weights so the summed items closely fit the remaining macro budget.',
    'For each idea provide: title (non-empty string), prepMinutes (number >= 0), summary (short 1-sentence description), and items[] where each item MUST have name, grams (>0), per100g (calories, protein, carbs, fat, fiber in g), and microsPer100g (sodiumMg, potassiumMg, calciumMg, ironMg, magnesiumMg, zincMg, vitaminAMcg, vitaminCMg, vitaminDMcg, vitaminB6Mg, vitaminB12Mcg, folateMcg, sugarG, addedSugarG, saturatedFatG, cholesterolMg, caffeineMg, alcoholG per 100g).',
    'Always estimate non-zero vitamins, minerals, and extended nutrients (sugarG, addedSugarG, saturatedFatG, cholesterolMg, caffeineMg, alcoholG) in microsPer100g; only omit keys equal to 0.',
    'Return ONLY compact JSON matching this schema:',
    '{"ideas":[{"title":"Chicken Adobo & Garlic Rice Bowl","prepMinutes":15,"summary":"Savory high-protein chicken breast adobo with steamed rice.","items":[{"name":"Chicken Breast, Cooked","grams":180,"per100g":{"calories":165,"protein":31,"carbs":0,"fat":3.6,"fiber":0},"microsPer100g":{"sodiumMg":74,"potassiumMg":256,"ironMg":1,"vitaminB6Mg":0.6,"saturatedFatG":1,"cholesterolMg":85}}]}]}',
  ]
    .filter(Boolean)
    .join('\n');

  const deadline = new AbortController();
  const signal = AbortSignal.any([request.signal, deadline.signal, ...(streamSignal ? [streamSignal] : [])]);
  let activityTimer = setTimeout(() => deadline.abort('first_output'), MEAL_SCAN_TEXT_START_MS);
  let lastUpdate = -Infinity;
  try {
    progress?.('waiting_for_ai');
    const rawAiOutput = await callVisionChatCompletion(
      [
        {
          role: 'user',
          content: promptText,
        },
      ],
      {
        temperature: 0.3,
        maxTokens: 3000,
        signal,
        timeoutMs: null,
        enableCache: false,
        onOutput: progress ? event => {
          if (event.kind === 'headers') {
            progress(event.streaming ? 'provider_connected' : 'buffered_response');
          } else {
            clearTimeout(activityTimer);
            activityTimer = setTimeout(() => deadline.abort('idle'), MEAL_SCAN_IDLE_MS);
            if (performance.now() - lastUpdate >= 500) {
              lastUpdate = performance.now();
              progress('receiving_output', event.chunks);
            }
          }
        } : undefined,
      }
    );

    clearTimeout(activityTimer);
    signal.throwIfAborted();
    progress?.('preparing_review');
    const parsed = parseAiJsonResponse(rawAiOutput, AiMealIdeasResponseSchema);
    if (Array.isArray(planSlots) && (parsed.ideas.length !== planSlots.length ||
      planSlots.some(slot => parsed.ideas.filter(idea => idea.slot === slot).length !== 1))) {
      return NextResponse.json({ error: 'The AI did not return all requested meal categories. Please retry.' }, { status: 422, headers: NO_STORE_HEADERS });
    }
    const enrichedIdeas: AiMealIdea[] = await Promise.all(
      parsed.ideas.map(async (idea) => ({
        ...idea,
        items: await enrichMealItemsWithStaples(idea.items),
      }))
    );

    signal.throwIfAborted();
    return NextResponse.json(
      { ideas: enrichedIdeas },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    if (deadline.signal.aborted && !request.signal.aborted && !streamSignal?.aborted) {
      const reason = deadline.signal.reason;
      logDiagnostic('ai_provider', { phase: 'model_output', stage: `meal_ideas_${reason}`, outcome: 'timeout' }, true);
      const error = reason === 'idle'
        ? `The AI started replying but sent no new output for ${MEAL_SCAN_IDLE_MS / 1000} seconds.`
        : `The AI sent no usable meal ideas response within ${MEAL_SCAN_TEXT_START_MS / 1000} seconds.`;
      return NextResponse.json({ code: 'meal_ideas_timeout', reason, error }, { status: 504, headers: NO_STORE_HEADERS });
    }
    if (err instanceof AiServiceError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.status, headers: NO_STORE_HEADERS }
      );
    }
    const message = err instanceof Error ? err.message : 'Failed to generate meal ideas';
    return NextResponse.json(
      { error: message },
      { status: 422, headers: NO_STORE_HEADERS }
    );
  } finally {
    clearTimeout(activityTimer);
  }
}

export const POST = withAiProgressStream(observeApi('ai_meal_ideas', postHandler, true));
