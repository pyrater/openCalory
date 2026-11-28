import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { PROFILE_HEADER, type ProfileSummary } from './profile-contract';
import { getSessionProfile, isProfileMode, profileForShortcut } from './profile-registry';
export { isActiveProfileId } from './profile-registry';
export { PROFILE_HEADER } from './profile-contract';
export type { ProfileSummary } from './profile-contract';
export const SYNC_SESSION_COOKIE = 'opencalory_sync_session';
export const SYNC_SESSION_MAX_AGE_SECONDS = 2_592_000;
export const NO_STORE_HEADERS = { 'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0' };
function getSyncAccessKey(): string { return process.env.SYNC_ACCESS_KEY?.trim() ?? ''; }
function timingSafeEqualStrings(a: string, b: string, key: string): boolean { return crypto.timingSafeEqual(crypto.createHmac('sha256', key).update(a).digest(), crypto.createHmac('sha256', key).update(b).digest()); }
export function isSyncAuthConfigured(): boolean { return isProfileMode() || getSyncAccessKey().length > 0; }
export function verifyPassphrase(candidate: string): boolean { const key = getSyncAccessKey(); return Boolean(key && typeof candidate === 'string' && candidate.length && timingSafeEqualStrings(candidate,key,key)); }
export function createSyncSessionToken(): string { const key=getSyncAccessKey(); if (!key) throw new Error('SYNC_ACCESS_KEY is not configured'); const exp=Date.now()+SYNC_SESSION_MAX_AGE_SECONDS*1000; const nonce=crypto.randomBytes(16).toString('base64url'); const payload=`v1.${exp}.${nonce}`; return `${payload}.${crypto.createHmac('sha256',key).update(payload).digest('base64url')}`; }
export function verifySyncSessionToken(token: string): boolean { const key=getSyncAccessKey(); if (!key || typeof token!=='string') return false; const parts=token.split('.'); if(parts.length!==4) return false; const [v,exp,nonce,sig]=parts; if(v!=='v1'||!nonce||!sig||!Number.isFinite(Number(exp))||Number(exp)<=Date.now()) return false; const expected=crypto.createHmac('sha256',key).update(`${v}.${exp}.${nonce}`).digest('base64url'); const a=Buffer.from(sig), b=Buffer.from(expected); return a.length===b.length&&crypto.timingSafeEqual(a,b); }
export function readSessionCookie(request?: Request): string | null {
  const value = request?.headers.get('cookie')?.split(';').map(pair => pair.trim()).find(pair => pair.startsWith(`${SYNC_SESSION_COOKIE}=`));
  if (!value) return null;
  const token = value.slice(SYNC_SESSION_COOKIE.length + 1);
  return /^[A-Za-z0-9_.-]{1,256}$/.test(token) ? token : null;
}
export function getBrowserProfile(request?: Request): ProfileSummary|null { if(!isProfileMode()||!request)return null; const token=readSessionCookie(request); return token?getSessionProfile(token):null; }
export function getRequestProfile(request?: Request): ProfileSummary|null { if(!isProfileMode()||!request)return null; const profile=getBrowserProfile(request); return profile && request.headers.get(PROFILE_HEADER)===profile.id?profile:null; }
export function getShortcutProfile(token: string): ProfileSummary | null { return isProfileMode() ? profileForShortcut(token) : null; }
export function isSyncRequestAuthenticated(request?: Request): boolean {
 if (!isSyncAuthConfigured()) return true;
 if (!request) return false;
 if (isProfileMode()) return Boolean(getRequestProfile(request));
 const bearer=/^Bearer\s+(.+)$/i.exec(request.headers.get('authorization')?.trim()??'')?.[1]?.trim(); if(bearer&&verifyPassphrase(bearer))return true;
 const token=readSessionCookie(request); return Boolean(token&&verifySyncSessionToken(token));
}
export function requireSyncAuth(request?: Request): NextResponse|null { return isSyncRequestAuthenticated(request)?null:NextResponse.json({ok:false,error:'Unauthorized',authRequired:true},{status:401,headers:NO_STORE_HEADERS}); }
