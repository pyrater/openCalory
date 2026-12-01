import { open, stat } from 'node:fs/promises';
import { isAbsolute } from 'node:path';

const MAX_SHORTCUT_BYTES = 1024 * 1024;

function shortcutPath(): string | null {
  const file = process.env.APPLE_HEALTH_SHORTCUT_FILE?.trim();
  return file && isAbsolute(file) && file.endsWith('.shortcut') ? file : null;
}

export async function getAppleHealthInstaller() {
  const file = shortcutPath();
  const info = file ? await stat(file).catch(() => null) : null;
  const downloadAvailable = Boolean(info?.isFile() && info.size > 0 && info.size <= MAX_SHORTCUT_BYTES);
  const configuredUrl = process.env.APPLE_HEALTH_SHORTCUT_ICLOUD_URL?.trim() ?? '';
  const iCloudUrl = /^https:\/\/(?:www\.)?icloud\.com\/shortcuts\/[a-f0-9]{32}$/i.test(configuredUrl) ? configuredUrl : null;
  return downloadAvailable || iCloudUrl ? { downloadAvailable, iCloudUrl } : undefined;
}

export async function readAppleHealthShortcut(): Promise<Uint8Array<ArrayBuffer> | null> {
  const path = shortcutPath();
  if (!path) return null;
  // Serve the operator-supplied export byte for byte; modifying it invalidates Apple's signature.
  try {
    const info = await stat(path);
    if (!info.isFile() || info.size === 0 || info.size > MAX_SHORTCUT_BYTES) return null;
    const file = await open(path, 'r');
    try {
      const bytes = new Uint8Array(info.size + 1);
      const { bytesRead } = await file.read(bytes, 0, bytes.length, 0);
      return bytesRead === info.size ? bytes.subarray(0, bytesRead) : null;
    } finally {
      await file.close();
    }
  } catch {
    return null;
  }
}
