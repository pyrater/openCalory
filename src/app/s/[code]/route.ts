import { NO_STORE_HEADERS } from '@/lib/auth/sync-auth';
import { isMealShareCode, shortMealShareDestination } from '@/lib/nutrition/meal-share';

export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!isMealShareCode(code)) return new Response('Invalid meal share link.', { status: 404, headers: NO_STORE_HEADERS });
  // Hand off only the code. The Food Log fetches the snapshot after profile binding.
  return new Response(null, { status: 302, headers: { ...NO_STORE_HEADERS, Location: shortMealShareDestination(code), 'Referrer-Policy': 'no-referrer' } });
}
