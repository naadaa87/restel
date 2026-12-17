// 호스트 센터 보조 기능: 후기 관리·답글, 공간별 성과, 자주 쓰는 답변
import { nowIso } from './text';
import { kstDay, addDays } from './analytics';

export type HostReview = { id: number; space_slug: string; member_id: number; rating: number; body: string; lang: string; status: string; created_at: string; host_reply: string; host_replied_at: string | null; nickname: string; avatar: string; space_name: string; verified: number };

export async function listReviewsForHost(d: D1Database, hostId: number) {
  return ((await d.prepare(`SELECT r.*, m.nickname, m.avatar, s.name_json space_name,
      EXISTS(SELECT 1 FROM bookings b WHERE b.member_id = r.member_id AND b.space_slug = r.space_slug AND b.status = 'completed') verified
    FROM reviews r JOIN spaces s ON s.slug = r.space_slug JOIN members m ON m.id = r.member_id
    WHERE s.host_id = ? AND r.status = 'visible' ORDER BY r.id DESC LIMIT 200`).bind(hostId).all()).results || []) as HostReview[];
}
export async function getReviewForHost(d: D1Database, id: number, hostId: number) {
  return (await d.prepare("SELECT r.* FROM reviews r JOIN spaces s ON s.slug = r.space_slug WHERE r.id = ? AND s.host_id = ? AND r.status = 'visible'").bind(id, hostId).first<any>()) || null;
}
export async function replyReview(d: D1Database, id: number, reply: string) {
  await d.prepare('UPDATE reviews SET host_reply = ?, host_replied_at = ? WHERE id = ?').bind(reply.slice(0, 1000), reply ? nowIso() : null, id).run();
}
export async function unrepliedReviews(d: D1Database, hostId: number) {
  return (await d.prepare("SELECT COUNT(*) n FROM reviews r JOIN spaces s ON s.slug = r.space_slug WHERE s.host_id = ? AND r.status = 'visible' AND r.host_reply = ''").bind(hostId).first<{ n: number }>())?.n || 0;
}

export type SpaceInsight = { slug: string; name: string; status: string; pv: number; visitors: number; wishes: number; inquiries: number; replied: number; avgReplyHours: number | null; requested: number; confirmed: number; completed: number; cancelled: number; reviews: number; rating: number };
/** 최근 N일 공간별 성과: 조회 · 찜 · 문의 · 예약 · 후기 */
export async function hostInsights(d: D1Database, hostId: number, days = 30) {
  const to = kstDay(); const from = addDays(to, -(days - 1));
  const fromIso = new Date(Date.now() - days * 86400000).toISOString();
  const spaces = ((await d.prepare('SELECT slug, name_json, status FROM spaces WHERE host_id = ? ORDER BY id').bind(hostId).all<any>()).results || []);
  if (!spaces.length) return { from, to, days, rows: [] as SpaceInsight[], daily: [] as { day: string; pv: number }[], total: null as any };
  const keys = spaces.map((s) => `/spaces/${s.slug}`);
  const ph = keys.map(() => '?').join(',');
  const slugs = spaces.map((s) => s.slug);
  const all = async (sql: string, ...args: any[]) => { try { return ((await d.prepare(sql).bind(...args).all<any>()).results || []); } catch { return []; } };
  const [pv, daily, wish, inq, book, rev] = await Promise.all([
    all(`SELECT page_key, COUNT(*) pv, COUNT(DISTINCT vid) visitors FROM analytics_events WHERE type = 'pageview' AND day BETWEEN ? AND ? AND page_key IN (${ph}) GROUP BY page_key`, from, to, ...keys),
    all(`SELECT day, COUNT(*) pv FROM analytics_events WHERE type = 'pageview' AND day BETWEEN ? AND ? AND page_key IN (${ph}) GROUP BY day ORDER BY day`, from, to, ...keys),
    all(`SELECT space_slug, COUNT(*) n FROM wishlists WHERE space_slug IN (${ph}) GROUP BY space_slug`, ...slugs),
    all(`SELECT space_slug, COUNT(*) n, SUM(CASE WHEN reply != '' THEN 1 ELSE 0 END) replied, AVG(CASE WHEN replied_at IS NOT NULL THEN (julianday(replied_at) - julianday(created_at)) * 24 END) hrs FROM inquiries WHERE kind = 'space' AND host_id = ? AND created_at >= ? GROUP BY space_slug`, hostId, fromIso),
    all(`SELECT space_slug, SUM(CASE WHEN status = 'requested' THEN 1 ELSE 0 END) requested, SUM(CASE WHEN status = 'confirmed' THEN 1 ELSE 0 END) confirmed, SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) completed, SUM(CASE WHEN status IN ('cancelled','declined') THEN 1 ELSE 0 END) cancelled FROM bookings WHERE host_id = ? AND created_at >= ? GROUP BY space_slug`, hostId, fromIso),
    all(`SELECT space_slug, COUNT(*) n, AVG(rating) avg FROM reviews WHERE status = 'visible' AND space_slug IN (${ph}) GROUP BY space_slug`, ...slugs),
  ]);
  const by = (rows: any[], key: string) => Object.fromEntries(rows.map((r) => [String(r[key]).replace('/spaces/', ''), r]));
  const P = by(pv, 'page_key'), W = by(wish, 'space_slug'), I = by(inq, 'space_slug'), B = by(book, 'space_slug'), R = by(rev, 'space_slug');
  const name = (j: string) => { try { const o = JSON.parse(j || '{}'); return o.ko || o.en || ''; } catch { return ''; } };
  const rows: SpaceInsight[] = spaces.map((s) => ({
    slug: s.slug, name: name(s.name_json) || s.slug, status: s.status,
    pv: P[s.slug]?.pv || 0, visitors: P[s.slug]?.visitors || 0, wishes: W[s.slug]?.n || 0,
    inquiries: I[s.slug]?.n || 0, replied: I[s.slug]?.replied || 0, avgReplyHours: I[s.slug]?.hrs != null ? Math.round(I[s.slug].hrs * 10) / 10 : null,
    requested: B[s.slug]?.requested || 0, confirmed: B[s.slug]?.confirmed || 0, completed: B[s.slug]?.completed || 0, cancelled: B[s.slug]?.cancelled || 0,
    reviews: R[s.slug]?.n || 0, rating: R[s.slug]?.avg ? Math.round(R[s.slug].avg * 10) / 10 : 0,
  }));
  const sum = (k: keyof SpaceInsight) => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0);
  const inqN = sum('inquiries'), repN = sum('replied');
  const total = { pv: sum('pv'), visitors: sum('visitors'), wishes: sum('wishes'), inquiries: inqN, replyRate: inqN ? Math.round((repN / inqN) * 100) : null, bookings: sum('requested') + sum('confirmed') + sum('completed') + sum('cancelled'), completed: sum('completed'), reviews: sum('reviews') };
  // 빈 날짜를 0으로 채운 일별 조회
  const dm = Object.fromEntries(daily.map((r) => [r.day, r.pv]));
  const series: { day: string; pv: number }[] = [];
  for (let i = 0; i < days; i++) { const day = addDays(from, i); series.push({ day, pv: dm[day] || 0 }); }
  return { from, to, days, rows, daily: series, total };
}

export const DEFAULT_QUICK_REPLIES = [
  '문의 주셔서 감사합니다. 말씀하신 날짜와 시간에 이용하실 수 있습니다. 공간 페이지의 "예약 요청"에서 세션과 날짜를 골라 보내 주시면 바로 확정해 드리겠습니다.',
  '문의 주셔서 감사합니다. 아쉽게도 말씀하신 날짜는 이미 예약이 차 있습니다. 가능한 다른 날짜를 알려 주시면 확인해 드리겠습니다.',
  '찾아오시는 길과 입장 방법은 예약이 확정되면 안내문으로 보내 드립니다. 그 전에 궁금한 점이 있으면 편하게 물어봐 주세요.',
];
export function quickReplies(profileJson: string | null | undefined): string[] {
  try { const p = JSON.parse(profileJson || '{}'); if (Array.isArray(p.quickReplies)) return p.quickReplies.filter((x: any) => typeof x === 'string' && x.trim()).slice(0, 6); } catch { /* noop */ }
  return DEFAULT_QUICK_REPLIES;
}
export async function saveHostProfilePatch(d: D1Database, hostId: number, patch: Record<string, any>) {
  const cur = await d.prepare('SELECT profile_json FROM hosts WHERE id = ?').bind(hostId).first<{ profile_json: string }>();
  let p: any = {}; try { p = JSON.parse(cur?.profile_json || '{}'); } catch { p = {}; }
  await d.prepare('UPDATE hosts SET profile_json = ? WHERE id = ?').bind(JSON.stringify({ ...p, ...patch }), hostId).run();
}
