// 간편 로그인 콜백: 기존 회원이면 로그인, 처음이면 가입 마무리 화면으로
import type { APIRoute } from 'astro';
import { isProvider, oauthEnabled, fetchProfile } from '@/lib/oauth';
import { readData, signData } from '@/lib/auth';
import { localizePath, type Locale } from '@/i18n';
import { db } from '@/lib/db';
import { memberByIdentity, getMemberByEmail, linkIdentity, loginCookies, touchLogin } from '@/lib/members';

export const prerender = false;

export const GET: APIRoute = async (ctx) => {
  const { params, url, locals, cookies, redirect } = ctx;
  const env = (locals as any).runtime?.env || {};
  const p = params.provider;
  const st = await readData<{ state: string; lang: Locale; next: string; p: string }>(env, cookies.get('restel_oauth')?.value);
  cookies.delete('restel_oauth', { path: '/' });
  const lang = (st?.lang || 'ko') as Locale;
  const fail = (code = 'oauth') => redirect(localizePath('/login', lang) + '?err=' + code, 302);
  if (!isProvider(p) || !oauthEnabled(env)[p]) return fail('oauthOff');
  const code = url.searchParams.get('code');
  if (!st || st.p !== p || !code || url.searchParams.get('state') !== st.state) return fail();
  const d = await db(locals);
  if (!d) return fail('db');
  const profile = await fetchProfile(env, p, url.origin, code);
  if (!profile) return fail();
  let m = await memberByIdentity(d, p, profile.uid);
  if (!m && profile.email && profile.emailVerified) {
    // 같은 이메일로 이미 가입한 회원이면 로그인 방식을 연결한다
    m = await getMemberByEmail(d, profile.email);
    if (m) await linkIdentity(d, p, profile.uid, m.id, profile.email);
  }
  if (m) {
    if (m.status !== 'active') return fail('suspended');
    await touchLogin(d, m.id);
    await loginCookies(ctx as any, m);
    return redirect(st.next || localizePath('/me', lang), 302);
  }
  const pending = await signData(env, { p, uid: profile.uid, email: profile.emailVerified ? profile.email : '', name: profile.name, next: st.next }, 1200);
  cookies.set('restel_pending', pending, { path: '/', httpOnly: true, sameSite: 'lax', maxAge: 1200, secure: url.protocol === 'https:' });
  return redirect(localizePath('/signup/complete', lang), 302);
};
