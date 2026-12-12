// 간편 로그인(Google · Kakao) — 인가 코드 방식. 키가 등록된 방식만 화면에 노출된다.
// 필요한 시크릿: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET / KAKAO_REST_API_KEY (+ 선택 KAKAO_CLIENT_SECRET)
// 리디렉션 URI: https://restel.kr/auth/google/callback, https://restel.kr/auth/kakao/callback
export type Provider = 'google' | 'kakao';
export const isProvider = (s: string | undefined): s is Provider => s === 'google' || s === 'kakao';
export type OAuthProfile = { uid: string; email: string; emailVerified: boolean; name: string };

export function oauthEnabled(env: any) {
  return { google: !!(env?.GOOGLE_CLIENT_ID && env?.GOOGLE_CLIENT_SECRET), kakao: !!env?.KAKAO_REST_API_KEY };
}
export const redirectUri = (origin: string, p: Provider) => `${origin}/auth/${p}/callback`;

export function authorizeUrl(env: any, p: Provider, origin: string, state: string) {
  if (p === 'google') {
    const q = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: redirectUri(origin, p), response_type: 'code', scope: 'openid email profile', state, prompt: 'select_account' });
    return 'https://accounts.google.com/o/oauth2/v2/auth?' + q;
  }
  const q = new URLSearchParams({ client_id: env.KAKAO_REST_API_KEY, redirect_uri: redirectUri(origin, p), response_type: 'code', state });
  return 'https://kauth.kakao.com/oauth/authorize?' + q;
}

export async function fetchProfile(env: any, p: Provider, origin: string, code: string): Promise<OAuthProfile | null> {
  try {
    if (p === 'google') {
      const tr = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: redirectUri(origin, p), grant_type: 'authorization_code' }),
      });
      const tk: any = await tr.json();
      if (!tr.ok || !tk.access_token) { console.error('google token', tr.status, JSON.stringify(tk).slice(0, 300)); return null; }
      const ur = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${tk.access_token}` } });
      const u: any = await ur.json();
      if (!ur.ok || !u.sub) return null;
      return { uid: String(u.sub), email: String(u.email || '').toLowerCase(), emailVerified: !!u.email_verified, name: String(u.given_name || u.name || '') };
    }
    const body = new URLSearchParams({ grant_type: 'authorization_code', client_id: env.KAKAO_REST_API_KEY, redirect_uri: redirectUri(origin, p), code });
    if (env.KAKAO_CLIENT_SECRET) body.set('client_secret', env.KAKAO_CLIENT_SECRET);
    const tr = await fetch('https://kauth.kakao.com/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' }, body });
    const tk: any = await tr.json();
    if (!tr.ok || !tk.access_token) { console.error('kakao token', tr.status, JSON.stringify(tk).slice(0, 300)); return null; }
    const ur = await fetch('https://kapi.kakao.com/v2/user/me', { headers: { Authorization: `Bearer ${tk.access_token}` } });
    const u: any = await ur.json();
    if (!ur.ok || !u.id) return null;
    const acc = u.kakao_account || {};
    return { uid: String(u.id), email: String(acc.email || '').toLowerCase(), emailVerified: !!(acc.is_email_valid && acc.is_email_verified), name: String(acc.profile?.nickname || u.properties?.nickname || '') };
  } catch (e) { console.error('oauth profile', e); return null; }
}
