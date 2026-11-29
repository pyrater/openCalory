import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PROFILE_KEY_MIN_LENGTH, type ProfileSummary } from './profile-contract';
function ownerKey(): string { return process.env.PROFILE_MASTER_KEY?.trim() ?? ''; }
export function ownerDatabasePath(): string {
  const raw=process.env.TURSO_DATABASE_URL?.trim()||process.env.DATABASE_URL?.trim()||'file:./opencalory.db';
  if(!raw.startsWith('file:'))throw new Error('Profile mode requires a local file database');
  const file=raw.slice(5).split('?')[0];
  if(!file||file===':memory:')throw new Error('Profile mode requires a persistent local database');
  return path.resolve(/* turbopackIgnore: true */ process.cwd(), decodeURIComponent(file));
}
export function openProfileRegistry() {
  const DatabaseSync=process.getBuiltinModule('node:sqlite')?.DatabaseSync;
  if(!DatabaseSync)throw new Error('Node.js with node:sqlite is required for profile mode');
  const file=ownerDatabasePath(); fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
  const conn=new DatabaseSync(`${file}.profiles.sqlite`);
  conn.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS profiles(id TEXT PRIMARY KEY, name TEXT NOT NULL, pass_hash TEXT NOT NULL, shortcut_hash TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1, owner INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY, profile_id TEXT NOT NULL, expires_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS garmin_keys(profile_id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE);
    CREATE TABLE IF NOT EXISTS garmin_personal(profile_id TEXT PRIMARY KEY, secret TEXT NOT NULL, last_attempt INTEGER NOT NULL DEFAULT 0, last_success INTEGER);
    CREATE TABLE IF NOT EXISTS auth_failures(scope TEXT NOT NULL, count INTEGER NOT NULL, reset_at INTEGER NOT NULL, PRIMARY KEY(scope));
    CREATE TABLE IF NOT EXISTS profile_totp(profile_id TEXT PRIMARY KEY, secret TEXT NOT NULL, setup_session TEXT, expires_at INTEGER, last_step INTEGER NOT NULL DEFAULT -1);
    CREATE TABLE IF NOT EXISTS profile_recovery_codes(profile_id TEXT NOT NULL, code_hash TEXT NOT NULL, PRIMARY KEY(profile_id, code_hash));`);
  return conn;
}
const db = openProfileRegistry;
function ensureOwner(conn: ReturnType<typeof db>): void {
  conn.prepare("INSERT OR IGNORE INTO profiles(id,name,pass_hash,owner) VALUES('owner','Owner','',1)").run();
}
function same(a: string, b: string): boolean {
  return crypto.timingSafeEqual(Buffer.from(tokenHash(a), 'hex'), Buffer.from(tokenHash(b), 'hex'));
}
const tokenHash = (value: string) => crypto.createHash('sha256').update(value).digest('hex');
function saltHash(value: string, salt: string): string { return crypto.scryptSync(value, salt, 32).toString('hex'); }
function hash(value: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}:${saltHash(value, salt)}`;
}
function passwordMatches(value: string, stored: string): boolean {
  const [salt, digest] = stored.split(':');
  return Boolean(salt && digest && same(saltHash(value, salt), digest));
}
function validKey(value: string): boolean { return Boolean(value.trim()) && value.length <= 256; }
export function isMasterConfigured(): boolean { const key = ownerKey(); return validKey(key) && key.length >= PROFILE_KEY_MIN_LENGTH; }
export function verifyMasterKey(value: string): boolean { return isMasterConfigured() && validKey(value) && same(value.trim(), ownerKey()); }
const summary=(row:Record<string,unknown>):ProfileSummary=>({id:String(row.id),name:String(row.name),isOwner:Number(row.owner)===1});
export function isProfileMode(): boolean {
  if (ownerKey()) return true;
  try { return fs.existsSync(`${ownerDatabasePath()}.profiles.sqlite`); } catch { return false; }
}
export function getProfiles():ProfileSummary[]{const conn=db();try{ensureOwner(conn);return(conn.prepare('SELECT id,name,owner FROM profiles WHERE active=1 ORDER BY owner DESC,name').all() as Record<string,unknown>[]).map(summary);}finally{conn.close();}}
export function authenticateProfile(passphrase: string, profileId?: string): ProfileSummary | null {
  if (!validKey(passphrase)) return null;
  const conn = db();
  try {
    ensureOwner(conn);
    const rows = conn.prepare('SELECT id,name,owner,pass_hash FROM profiles WHERE active=1').all();
    const found = rows.find(row => {
      if (profileId && row.id !== profileId) return false;
      const envKey = process.env.SYNC_ACCESS_KEY?.trim() ?? '';
      return row.owner === 1 && !row.pass_hash
        ? Boolean(envKey && same(passphrase.trim(), envKey))
        : passwordMatches(passphrase.trim(), String(row.pass_hash));
    });
    return found ? summary(found) : null;
  } finally { conn.close(); }
}
export function createProfile(name:string,passphrase:string):ProfileSummary{const id=crypto.randomUUID(),conn=db();try{conn.prepare('INSERT INTO profiles(id,name,pass_hash,owner) VALUES(?,?,?,0)').run(id,name.trim(),hash(passphrase.trim()));return{id,name:name.trim(),isOwner:false};}finally{conn.close();}}
export function createSession(profileId:string):string{const token=crypto.randomBytes(32).toString('base64url'),conn=db();try{conn.prepare('DELETE FROM sessions WHERE expires_at<=?').run(Date.now());conn.prepare('INSERT INTO sessions(token_hash,profile_id,expires_at) VALUES(?,?,?)').run(tokenHash(token),profileId,Date.now()+2_592_000_000);return token;}finally{conn.close();}}
export function getSessionProfile(token:string):ProfileSummary|null{const conn=db();try{const row=conn.prepare('SELECT p.id,p.name,p.owner FROM sessions s JOIN profiles p ON p.id=s.profile_id WHERE s.token_hash=? AND s.expires_at>? AND p.active=1').get(tokenHash(token),Date.now()) as Record<string,unknown>|undefined;return row?summary(row):null;}finally{conn.close();}}
export function revokeSession(token:string):void{const conn=db();try{conn.prepare('DELETE FROM sessions WHERE token_hash=?').run(tokenHash(token));}finally{conn.close();}}
export function profileForShortcut(token: string): ProfileSummary | null {
  if (!validKey(token)) return null;
  const conn = db();
  try {
    ensureOwner(conn);
    const row = conn.prepare('SELECT id,name,owner FROM profiles WHERE active=1 AND shortcut_hash=?').get(tokenHash(token));
    if (row) return summary(row);
    const env = process.env.SHORTCUT_API_KEY?.trim();
    if (!env || !same(token, env)) return null;
    const owner = conn.prepare("SELECT id,name,owner FROM profiles WHERE id='owner' AND active=1 AND shortcut_hash=''").get();
    return owner ? summary(owner) : null;
  } finally { conn.close(); }
}
export function hasProfileShortcut(id: string): boolean {
  const conn = db();
  try {
    const row = conn.prepare('SELECT shortcut_hash,owner FROM profiles WHERE active=1 AND id=?').get(id);
    return Boolean(row && (row.shortcut_hash || (row.owner === 1 && process.env.SHORTCUT_API_KEY?.trim())));
  } finally { conn.close(); }
}
export function profileForGarminKey(token: string): ProfileSummary | null {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const conn = db();
  try {
    const row = conn.prepare(`SELECT p.id,p.name,p.owner FROM garmin_keys g
      JOIN profiles p ON p.id=g.profile_id WHERE g.token_hash=? AND p.active=1`).get(tokenHash(token));
    return row ? summary(row) : null;
  } finally { conn.close(); }
}

export function hasGarminKey(id: string): boolean {
  const conn = db();
  try { return Boolean(conn.prepare('SELECT 1 FROM garmin_keys WHERE profile_id=?').get(id)); }
  finally { conn.close(); }
}

export function setGarminKey(id: string, action: 'rotate' | 'disconnect'): string | null {
  const conn = db();
  try {
    if (action === 'disconnect') {
      conn.prepare('DELETE FROM garmin_keys WHERE profile_id=?').run(id);
      return null;
    }
    const key = crypto.randomBytes(32).toString('base64url');
    const result = conn.prepare(`INSERT INTO garmin_keys(profile_id,token_hash)
      SELECT id,? FROM profiles WHERE id=? AND active=1
      ON CONFLICT(profile_id) DO UPDATE SET token_hash=excluded.token_hash`).run(tokenHash(key), id);
    return result.changes ? key : null;
  } finally { conn.close(); }
}

export function renameProfile(id:string,name:string):void{const conn=db();try{conn.prepare('UPDATE profiles SET name=? WHERE id=? AND active=1').run(name.trim(),id);}finally{conn.close();}}
export function rotateShortcut(id:string):string{const token=crypto.randomBytes(32).toString('base64url'),conn=db();try{conn.prepare('UPDATE profiles SET shortcut_hash=? WHERE id=? AND active=1').run(tokenHash(token),id);return token;}finally{conn.close();}}
export function rotatePassphrase(id: string, current: string, next: string): boolean {
  if (!authenticateProfile(current, id) || !validKey(next) || next.trim().length < PROFILE_KEY_MIN_LENGTH || verifyMasterKey(next) || authenticateProfile(next)) return false;
  const conn = db();
  try {
    conn.exec('BEGIN IMMEDIATE');
    conn.prepare('UPDATE profiles SET pass_hash=? WHERE id=? AND active=1').run(hash(next.trim()), id);
    conn.prepare('DELETE FROM sessions WHERE profile_id=?').run(id);
    conn.exec('COMMIT');
    return true;
  } finally { conn.close(); }
}
export function disableProfile(id: string, passphrase: string): boolean {
  if (!authenticateProfile(passphrase, id)) return false;
  const conn = db();
  try {
    conn.exec('BEGIN IMMEDIATE');
    conn.prepare("UPDATE profiles SET active=0,name='',pass_hash='',shortcut_hash='' WHERE id=?").run(id);
    conn.prepare('DELETE FROM garmin_keys WHERE profile_id=?').run(id);
    conn.prepare('DELETE FROM profile_totp WHERE profile_id=?').run(id);
    conn.prepare('DELETE FROM garmin_personal WHERE profile_id=?').run(id);
    conn.prepare('DELETE FROM profile_recovery_codes WHERE profile_id=?').run(id);
    conn.prepare('DELETE FROM sessions WHERE profile_id=?').run(id);
    conn.exec('COMMIT');
    return true;
  } finally { conn.close(); }
}
export function isActiveProfileId(id:string):boolean{const conn=db();try{return Boolean(conn.prepare('SELECT 1 FROM profiles WHERE id=? AND active=1').get(id));}finally{conn.close();}}
export function checkRateLimit(scope: string, action: 'check' | 'fail' | 'reset'): boolean {
  const conn = db();
  try {
    const now = Date.now();
    const row = conn.prepare('SELECT count,reset_at FROM auth_failures WHERE scope=? AND reset_at>?').get(scope, now);
    if (action === 'reset') conn.prepare('DELETE FROM auth_failures WHERE scope=?').run(scope);
    if (action === 'fail' && Number(row?.count ?? 0) < 10) {
      conn.prepare('INSERT OR REPLACE INTO auth_failures(scope,count,reset_at) VALUES(?,?,?)')
        .run(scope, Number(row?.count ?? 0) + 1, Number(row?.reset_at ?? now + 900_000));
    }
    return action === 'reset' || Number(row?.count ?? 0) < 10;
  } finally { conn.close(); }
}
