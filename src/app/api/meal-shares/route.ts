import { hasValidRequestOrigin } from '@/lib/auth/request-origin';
import { NO_STORE_HEADERS, requireSyncAuth } from '@/lib/auth/sync-auth';
import { encodeMealShare, isMealShareCode, MAX_MEAL_SHARE_BODY, readMealShare } from '@/lib/nutrition/meal-share';
import { loadMealShare, saveMealShare } from '@/lib/nutrition/meal-share-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function error(status: number, message: string) {
  return Response.json({ error: message }, { status, headers: NO_STORE_HEADERS });
}

async function readSnapshot(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let size = 0;
  let snapshot = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return snapshot + decoder.decode();
      size += value.byteLength;
      if (size > MAX_MEAL_SHARE_BODY) {
        void reader.cancel().catch(() => {});
        return null;
      }
      snapshot += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

export async function POST(request: Request) {
  if (!hasValidRequestOrigin(request)) return error(403, 'Invalid request origin.');
  const unauthorized = requireSyncAuth(request);
  if (unauthorized) return unauthorized;
  const snapshot = await readSnapshot(request).catch(() => null);
  const meal = snapshot && readMealShare(snapshot);
  if (!meal) return error(400, 'Invalid or oversized meal share.');
  try {
    const code = await saveMealShare(encodeMealShare(meal));
    if (!code) return error(503, 'No space for more share links right now.');
    return Response.json({ code }, { status: 201, headers: NO_STORE_HEADERS });
  } catch {
    return error(503, 'Short links are unavailable right now.');
  }
}

export async function GET(request: Request) {
  const unauthorized = requireSyncAuth(request);
  if (unauthorized) return unauthorized;
  const code = new URL(request.url).searchParams.get('code');
  if (!isMealShareCode(code)) return error(404, 'Share link not found or expired.');
  try {
    const snapshot = await loadMealShare(code);
    if (!snapshot) return error(404, 'Share link not found or expired.');
    return new Response(snapshot, { headers: { ...NO_STORE_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' } });
  } catch {
    return error(503, 'Short links are unavailable right now.');
  }
}
