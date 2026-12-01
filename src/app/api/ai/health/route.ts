import { observeApi } from '@/lib/server-diagnostics';
import { NextResponse } from 'next/server';
import {
  getServerAiConfig,
  callVisionChatCompletionWithMeta,
  sanitizeError,
} from '@/lib/ai/openai-compat';
import { NO_STORE_HEADERS, requireSyncAuth } from '@/lib/auth/sync-auth';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

async function getHandler(request?: Request) {
  const authError = requireSyncAuth(request);
  if (authError) return authError;

  const config = getServerAiConfig();

  const headers = NO_STORE_HEADERS;

  if (!config.isConfigured) {
    return NextResponse.json(
      {
        configured: false,
        model: '',
        reachable: false,
      },
      { status: 200, headers }
    );
  }

  try {
    // Perform a lightweight probe (with parallel ping across fallback candidates if configured)
    const result = await callVisionChatCompletionWithMeta(
      [{ role: 'user', content: 'Respond with OK' }],
      { signal: request?.signal, responseFormat: false }
    );

    return NextResponse.json(
      {
        configured: true,
        model: result.model,
        reachable: true,
      },
      { status: 200, headers }
    );
  } catch (err: unknown) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    const safeError = sanitizeError(rawMsg, config.apiKeys, config.customHeaders);

    return NextResponse.json(
      {
        configured: true,
        model: config.model,
        reachable: false,
        error: safeError,
      },
      { status: 200, headers }
    );
  }
}

export const GET = observeApi('ai_health', getHandler, true);
