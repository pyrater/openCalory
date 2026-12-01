import { NextResponse } from 'next/server';
import { NO_STORE_HEADERS } from '@/lib/auth/sync-auth';

export async function readAiObjectBody(request: Request): Promise<
  { body: Record<string, unknown>; error?: never } |
  { body?: never; error: Response }
> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return { error: NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400, headers: NO_STORE_HEADERS }) };
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: NextResponse.json({ error: 'Request body must be a JSON object' }, { status: 400, headers: NO_STORE_HEADERS }) };
  }
  return { body: body as Record<string, unknown> };
}