import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { openProfileRegistry, ownerDatabasePath } from './profile-registry';

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
type Registry = ReturnType<typeof openProfileRegistry>;

function transaction<T>(run: (db: Registry) => T): T {
  const db = openProfileRegistry();
  try {
    db.exec('BEGIN IMMEDIATE');
    const result = run(db);
    db.exec('COMMIT');
    return result;
  } finally { db.close(); }
}

function encryptionKey(create = false): Buffer {
  const file = `${ownerDatabasePath()}.totp-key`;
  if (create) {
    try { writeFileSync(file, randomBytes(32), { flag: 'wx', mode: 0o600 }); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
  }
  return readFileSync(file);
}

function seal(secret: Buffer, id: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(true), iv);
  cipher.setAAD(Buffer.from(id));
  const data = Buffer.concat([cipher.update(secret), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64url');
}

function unseal(sealed: string, id: string): Buffer {
  const data = Buffer.from(sealed, 'base64url');
  const cipher = createDecipheriv('aes-256-gcm', encryptionKey(), data.subarray(0, 12));
  cipher.setAAD(Buffer.from(id));
  cipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]);
}

function base32(secret: Buffer): string {
  const bits = [...secret].map(byte => byte.toString(2).padStart(8, '0')).join('');
  return bits.match(/.{5}/g)!.map(chunk => alphabet[parseInt(chunk, 2)]).join('');
}

function matchingStep(sealed: string, id: string, code: string, lastStep: number): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  let secret: Buffer;
  try { secret = unseal(sealed, id); } catch { return null; } // Recovery still works if the key file was lost.
  const current = Math.floor(Date.now() / 30_000);
  for (const step of [current, current - 1, current + 1]) {
    if (step <= lastStep || step < 0) continue;
    const counter = Buffer.alloc(8);
    counter.writeBigUInt64BE(BigInt(step));
    const digest = createHmac('sha1', secret).update(counter).digest();
    const expected = String((digest.readUInt32BE(digest[19] & 15) & 0x7fffffff) % 1_000_000).padStart(6, '0');
    if (timingSafeEqual(Buffer.from(code), Buffer.from(expected))) return step;
  }
  return null;
}

function active(db: Registry, id: string) {
  return db.prepare('SELECT secret,last_step FROM profile_totp WHERE profile_id=? AND setup_session IS NULL').get(id);
}

export function totpEnabled(id: string): boolean {
  const db = openProfileRegistry();
  try { return Boolean(active(db, id)); } finally { db.close(); }
}

export function startTotp(id: string, session: string): string | null {
  return transaction(db => {
    if (active(db, id)) return null;
    const secret = randomBytes(20);
    db.prepare('INSERT OR REPLACE INTO profile_totp(profile_id,secret,setup_session,expires_at) VALUES(?,?,?,?)')
      .run(id, seal(secret, id), hash(session), Date.now() + 600_000);
    return base32(secret);
  });
}

function revokeOtherSessions(db: Registry, id: string, session: string) {
  db.prepare('DELETE FROM sessions WHERE profile_id=? AND token_hash<>?').run(id, hash(session));
}

export function confirmTotp(id: string, session: string, code: string): string[] | null {
  return transaction(db => {
    const row = db.prepare('SELECT secret FROM profile_totp WHERE profile_id=? AND setup_session=? AND expires_at>?')
      .get(id, hash(session), Date.now());
    if (!row) return null;
    const step = matchingStep(String(row.secret), id, code, -1);
    if (step === null) return null;
    const recoveryCodes = Array.from({ length: 10 }, () => randomBytes(10).toString('hex').toUpperCase().match(/.{5}/g)!.join('-'));
    db.prepare('UPDATE profile_totp SET setup_session=NULL,expires_at=NULL,last_step=? WHERE profile_id=?').run(step, id);
    const insert = db.prepare('INSERT INTO profile_recovery_codes(profile_id,code_hash) VALUES(?,?)');
    for (const recovery of recoveryCodes) insert.run(id, hash(recovery.replaceAll('-', '')));
    revokeOtherSessions(db, id, session);
    return recoveryCodes;
  });
}

function verify(db: Registry, id: string, code: string): boolean {
  const row = active(db, id);
  if (!row) return false;
  if (/^[a-f\d-]{20,23}$/i.test(code)) {
    const normalized = code.replaceAll('-', '').toUpperCase();
    return normalized.length === 20 && Number(db.prepare('DELETE FROM profile_recovery_codes WHERE profile_id=? AND code_hash=?').run(id, hash(normalized)).changes) === 1;
  }
  const step = matchingStep(String(row.secret), id, code, Number(row.last_step));
  if (step === null) return false;
  db.prepare('UPDATE profile_totp SET last_step=? WHERE profile_id=?').run(step, id);
  return true;
}

export function consumeTotp(id: string, code: string): boolean {
  return transaction(db => verify(db, id, code.trim()));
}

export function disableTotp(id: string, session: string, code: string): boolean {
  return transaction(db => {
    if (!verify(db, id, code.trim())) return false;
    db.prepare('DELETE FROM profile_totp WHERE profile_id=?').run(id);
    db.prepare('DELETE FROM profile_recovery_codes WHERE profile_id=?').run(id);
    revokeOtherSessions(db, id, session);
    return true;
  });
}
