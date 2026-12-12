// 비밀번호 해시(PBKDF2) + 서명 쿠키 세션 (외부 서비스 불필요)
import { ensureSchema } from './db';
const enc = new TextEncoder();

function b64url(buf: ArrayBuffer | Uint8Array) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = ''; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64url(s: string) {
  s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '=';
  const bin = atob(s); const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, key, 256);
  return `pbkdf2$100000$${b64url(salt)}$${b64url(bits)}`;
}
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  try {
    const [algo, iterStr, saltB, hashB] = stored.split('$');
    if (algo !== 'pbkdf2') return false;
    const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: fromB64url(saltB), iterations: Number(iterStr), hash: 'SHA-256' }, key, 256);
    const a = new Uint8Array(bits), b = fromB64url(hashB);
    if (a.length !== b.length) return false;
    let diff = 0; for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
    return diff === 0;
  } catch { return false; }
}

// 세션 서명 키: SESSION_SECRET 환경 변수가 있으면 사용하고, 없으면 첫 사용 시 무작위 키를 만들어 D1(app_secrets)에 저장한다.
// 공개 저장소에 적힌 고정 기본값은 쓰지 않는다(쿠키 위조 방지).
let cachedSecret: string | null = null;
export async function sessionSecret(env: any): Promise<string | null> {
  const fromEnv = env?.SESSION_SECRET;
  if (typeof fromEnv === 'string' && fromEnv.length >= 16) return fromEnv;
  if (cachedSecret) return cachedSecret;
  const d = env?.DB;
  if (!d) return null;
  try {
    await ensureSchema(d);
    const read = async () => ((await d.prepare("SELECT value FROM app_secrets WHERE key = 'session_secret'").first()) as { value?: string } | null)?.value || null;
    let v = await read();
    if (!v) {
      const fresh = b64url(crypto.getRandomValues(new Uint8Array(32)));
      await d.prepare("INSERT INTO app_secrets (key, value, created_at) VALUES ('session_secret', ?, ?) ON CONFLICT(key) DO NOTHING").bind(fresh, new Date().toISOString()).run();
      v = await read();
    }
    cachedSecret = v;
    return v;
  } catch (e) {
    console.error('session secret error', e);
    return null;
  }
}

async function hmac(secret: string, data: string) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}

export type SessionKind = 'host' | 'admin' | 'member';
export type Session = { t: SessionKind; id?: number; email: string; name?: string; exp: number };

export async function signSession(env: any, s: Session): Promise<string> {
  const payload = b64url(enc.encode(JSON.stringify(s)));
  const secret = await sessionSecret(env);
  if (!secret) throw new Error('세션 키를 준비하지 못했습니다(D1 연결 확인).');
  const sig = await hmac(secret, payload);
  return `${payload}.${sig}`;
}
export async function readSession(env: any, token: string | undefined | null, type: SessionKind): Promise<Session | null> {
  if (!token) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const secret = await sessionSecret(env);
  if (!secret) return null;
  const expect = await hmac(secret, payload);
  if (expect !== sig) return null;
  try {
    const s = JSON.parse(new TextDecoder().decode(fromB64url(payload))) as Session;
    if (s.t !== type || s.exp < Date.now()) return null;
    return s;
  } catch { return null; }
}

export function cookieName(type: SessionKind) { return type === 'host' ? 'restel_host' : type === 'member' ? 'restel_member' : 'restel_admin'; }
/** 화면 표시용(로그인 여부·닉네임). 인증에는 쓰지 않는다 — HttpOnly가 아니라 헤더 스크립트가 읽는다 */
export const MEMBER_HINT_COOKIE = 'restel_mn';

export function setCookieHeader(name: string, value: string, maxAgeSec: number, secure: boolean) {
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure ? '; Secure' : ''}`;
}
export function clearCookieHeader(name: string) {
  return `${name}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

export function getCookie(request: Request, name: string): string | null {
  const c = request.headers.get('cookie') || '';
  const m = c.match(new RegExp('(?:^|;\\s*)' + name.replace(/[$()*+.?[\\\]^{|}]/g, '\\$&') + '=([^;]*)'));
  return m ? decodeURIComponent(m[1]) : null;
}

/** 같은 출처에서 온 POST인지 확인 (CSRF 완화) */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true; // 일부 브라우저·폼은 Origin을 보내지 않음
  try { return new URL(origin).host === new URL(request.url).host; } catch { return false; }
}

export function adminCredsOk(env: any, email: string, password: string) {
  const e = (env?.ADMIN_EMAIL || '').toLowerCase().trim();
  const p = env?.ADMIN_PASSWORD || '';
  if (!e || !p) return { ok: false, reason: 'ADMIN_EMAIL / ADMIN_PASSWORD 환경 변수가 설정되지 않았습니다.' };
  return { ok: email.toLowerCase().trim() === e && password === p, reason: '' };
}

// ---------- 짧게 쓰는 서명 데이터 (간편 로그인 state, 가입 대기 정보) ----------
export async function signData(env: any, data: Record<string, any>, ttlSec: number): Promise<string> {
  const secret = await sessionSecret(env);
  if (!secret) throw new Error('세션 키를 준비하지 못했습니다(D1 연결 확인).');
  const payload = b64url(enc.encode(JSON.stringify({ ...data, exp: Date.now() + ttlSec * 1000 })));
  return `${payload}.${await hmac(secret, 'data:' + payload)}`;
}
export async function readData<T = Record<string, any>>(env: any, token: string | undefined | null): Promise<T | null> {
  if (!token) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const secret = await sessionSecret(env);
  if (!secret || (await hmac(secret, 'data:' + payload)) !== sig) return null;
  try {
    const o = JSON.parse(new TextDecoder().decode(fromB64url(payload)));
    return o.exp && o.exp > Date.now() ? (o as T) : null;
  } catch { return null; }
}
export function randomToken(bytes = 24) { return b64url(crypto.getRandomValues(new Uint8Array(bytes))); }
