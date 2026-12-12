// 간편 로그인 시작: /auth/google?lang=en&next=/community
import type { APIRoute } from 'astro';
import { isProvider, oauthEnabled, authorizeUrl } from '@/lib/oauth';
import { signData, randomToken } from '@/lib/auth';
import { isLocale, localizePath } from '@/i18n';

export const prerender = false;

export const GET: APIRoute = async ({ params, url, locals, cookies, redirect }) => {
  const env = (locals as any).runtime?.env || {};
  const p = params.provider;
  const langQ = url.searchParams.get('lang') || 'ko';
  const lang = isLocale(langQ) ? langQ : 'ko';
  if (!isProvider(p) || !oauthEnabled(env)[p]) return redirect(localizePath('/login', lang) + '?err=oauthOff', 302);
  const next = url.searchParams.get('next') || '';
  const state = randomToken(18);
  const token = await signData(env, { state, lang, next: next.startsWith('/') && !next.startsWith('//') ? next : '', p }, 600);
  cookies.set('restel_oauth', token, { path: '/', httpOnly: true, sameSite: 'lax', maxAge: 600, secure: url.protocol === 'https:' });
  return redirect(authorizeUrl(env, p, url.origin, state), 302);
};
