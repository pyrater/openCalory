import { NO_STORE_HEADERS } from '@/lib/auth/sync-auth';
import { readAppleHealthShortcut } from '@/lib/auth/apple-health-installer';

export const dynamic = 'force-dynamic';

export async function GET() {
  // A shared template only. No profile configuration, credential, or health data is served here.
  const file = await readAppleHealthShortcut();
  if (!file) {
    return Response.json({ error: 'The Apple Health shortcut download is not available.' }, {
      status: 404,
      headers: NO_STORE_HEADERS,
    });
  }
  return new Response(file, {
    headers: {
      ...NO_STORE_HEADERS,
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': 'attachment; filename="OpenCalory-Apple-Health.shortcut"',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
