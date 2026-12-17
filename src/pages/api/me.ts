// 헤더의 알림 점 표시용: 로그인한 회원의 읽지 않은 알림 수
import type { APIRoute } from 'astro';
import { currentMember } from '@/lib/members';
import { unreadCount } from '@/lib/notify';

export const prerender = false;
export const GET: APIRoute = async (ctx) => {
  let n = 0, ok = false;
  try { const { d, me } = await currentMember(ctx as any); if (d && me) { ok = true; n = await unreadCount(d, me.id); } } catch { /* noop */ }
  return new Response(JSON.stringify({ ok, n }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
};
