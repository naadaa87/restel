// 회원 · 포인트(쉼표) · 등급 · 뱃지 · 랭킹 · 찜 · 후기
import type { Locale } from '@/config/site';
import { nowIso } from './text';
import { notify } from './notify';
import { db } from './db';
import { readSession, signSession, cookieName, MEMBER_HINT_COOKIE, hashPassword } from './auth';
import { kstDay, addDays } from './analytics';

export type MemberRow = {
  id: number; email: string | null; password_hash: string; nickname: string; avatar: string; bio: string; lang: string; country: string;
  status: 'active' | 'suspended' | 'left'; points: number; streak: number; best_streak: number; last_checkin: string;
  marketing: number; agreed_at: string; created_at: string; last_login_at: string | null; reset_token: string; reset_expires: number; admin_note: string;
};

// ---------- 등급 ----------
export const GRADES = [
  { key: 'seed', min: 0, icon: '🌰', ko: '씨앗' },
  { key: 'sprout', min: 100, icon: '🌱', ko: '새싹' },
  { key: 'leaf', min: 300, icon: '🍃', ko: '잎새' },
  { key: 'tree', min: 800, icon: '🌳', ko: '나무' },
  { key: 'forest', min: 2000, icon: '🌲', ko: '숲' },
  { key: 'moon', min: 5000, icon: '🌕', ko: '달문' },
] as const;
export type GradeKey = (typeof GRADES)[number]['key'];
export function gradeOf(points: number) {
  let g: (typeof GRADES)[number] = GRADES[0];
  for (const x of GRADES) if (points >= x.min) g = x;
  const idx = GRADES.findIndex((x) => x.key === g.key);
  const next = GRADES[idx + 1] || null;
  const progress = next ? Math.min(1, (points - g.min) / (next.min - g.min)) : 1;
  return { ...g, level: idx + 1, next, progress, toNext: next ? next.min - points : 0 };
}

// ---------- 포인트 규칙 ----------
// once: 평생 1회 / perDay: 하루 적립 횟수 한도 / uniqueRef: 같은 ref로는 1회만
export const POINT_RULES: Record<string, { pts: number; once?: boolean; perDay?: number; uniqueRef?: boolean; ko: string }> = {
  signup: { pts: 100, once: true, ko: '가입 환영' },
  profile: { pts: 30, once: true, ko: '프로필 완성' },
  checkin: { pts: 5, perDay: 1, ko: '오늘의 쉼표(출석)' },
  streak7: { pts: 20, uniqueRef: true, ko: '7일 연속 출석' },
  streak30: { pts: 100, uniqueRef: true, ko: '30일 연속 출석' },
  post: { pts: 10, perDay: 3, uniqueRef: true, ko: '글 작성' },
  comment: { pts: 3, perDay: 10, uniqueRef: true, ko: '댓글 작성' },
  liked: { pts: 2, perDay: 20, uniqueRef: true, ko: '내 글이 좋아요를 받음' },
  review: { pts: 30, uniqueRef: true, ko: '공간 후기 작성' },
  booking: { pts: 50, uniqueRef: true, ko: '이용 완료' },
  admin: { pts: 0, ko: '운영자 조정' },
  revoke: { pts: 0, ko: '삭제로 인한 회수' },
};

// ---------- 뱃지 ----------
export const BADGES = [
  { key: 'welcome', icon: '👋', ko: '첫 발걸음', koDesc: '레스텔에 가입' },
  { key: 'early', icon: '🌅', ko: '초기 멤버', koDesc: '2027년 6월까지 가입한 초기 멤버' },
  { key: 'first_post', icon: '✍️', ko: '첫 글', koDesc: '커뮤니티에 첫 글 작성' },
  { key: 'storyteller', icon: '📚', ko: '이야기꾼', koDesc: '글 10개 작성' },
  { key: 'commenter', icon: '💬', ko: '다정한 이웃', koDesc: '댓글 30개 작성' },
  { key: 'loved', icon: '💛', ko: '공감 받은 글', koDesc: '한 글에서 좋아요 10개' },
  { key: 'streak7', icon: '🗓️', ko: '일주일의 쉼', koDesc: '7일 연속 출석' },
  { key: 'streak30', icon: '🌙', ko: '한 달의 쉼', koDesc: '30일 연속 출석' },
  { key: 'reviewer', icon: '⭐', ko: '첫 후기', koDesc: '공간 후기 작성' },
  { key: 'explorer', icon: '🧭', ko: '쉼 탐험가', koDesc: '공간 5곳 찜' },
  { key: 'scout', icon: '🔎', ko: '쉼터 제보자', koDesc: '쉼터 추천 글 3개 작성' },
  { key: 'resteler', icon: '🛋️', ko: '레스텔러', koDesc: '레스텔 공간 첫 이용 완료' },
  { key: 'regular', icon: '🏡', ko: '단골', koDesc: '이용 완료 5회' },
  { key: 'forest', icon: '🌲', ko: '숲에 이르다', koDesc: '숲 등급 달성' },
] as const;
export const EARLY_UNTIL = '2027-06-30';
export const AVATARS = ['🌿', '🍵', '🌙', '🪷', '☁️', '🌊', '🕯️', '🪵', '🐚', '🍃', '🌾', '🫖', '🦢', '🧘', '⛰️', '🌸'];

// ---------- 닉네임 ----------
const RESERVED = ['admin', 'administrator', 'restel', 'official', 'staff', 'host', 'system', '레스텔', '운영자', '관리자', '운영팀', '공식'];
export function validNickname(n: string) {
  if (n.length < 2 || n.length > 16) return false;
  if (!/^[\p{L}\p{N}_]+$/u.test(n)) return false;
  return !RESERVED.some((w) => n.toLowerCase().includes(w));
}
export async function nicknameTaken(d: D1Database, n: string, exceptId = 0) {
  return !!(await d.prepare('SELECT id FROM members WHERE lower(nickname) = lower(?) AND id != ?').bind(n, exceptId).first());
}
export async function uniqueNickname(d: D1Database, base: string) {
  let b = (base || '').normalize('NFKC').replace(/[^\p{L}\p{N}_]/gu, '').slice(0, 12);
  if (b.length < 2 || !validNickname(b)) b = 'rest';
  for (let i = 0; i < 20; i++) {
    const cand = i === 0 ? b : `${b}${Math.floor(Math.random() * 9000 + 1000)}`;
    if (validNickname(cand) && !(await nicknameTaken(d, cand))) return cand;
  }
  return `rest${Date.now().toString(36)}`;
}

// ---------- 회원 ----------
export async function getMember(d: D1Database, id: number) {
  return (await d.prepare('SELECT * FROM members WHERE id = ?').bind(id).first<MemberRow>()) || null;
}
export async function getMemberByEmail(d: D1Database, email: string) {
  return (await d.prepare('SELECT * FROM members WHERE email = ?').bind(email.toLowerCase().trim()).first<MemberRow>()) || null;
}
export async function getMemberByNickname(d: D1Database, nickname: string) {
  return (await d.prepare('SELECT * FROM members WHERE lower(nickname) = lower(?)').bind(nickname).first<MemberRow>()) || null;
}
export async function createMember(d: D1Database, m: { email: string | null; password_hash?: string; nickname: string; lang: string; country?: string; marketing?: boolean }) {
  const now = nowIso();
  const avatar = AVATARS[Math.floor(Math.random() * AVATARS.length)];
  const r = await d.prepare('INSERT INTO members (email, password_hash, nickname, avatar, lang, country, marketing, agreed_at, created_at, last_login_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .bind(m.email ? m.email.toLowerCase().trim() : null, m.password_hash || '', m.nickname, avatar, m.lang, m.country || '', m.marketing ? 1 : 0, now, now, now).run();
  const id = r.meta.last_row_id as number;
  await award(d, id, 'signup');
  return id;
}
export async function linkIdentity(d: D1Database, provider: string, uid: string, memberId: number, email = '') {
  await d.prepare('INSERT INTO member_identities (provider, uid, member_id, email, created_at) VALUES (?,?,?,?,?) ON CONFLICT(provider, uid) DO NOTHING').bind(provider, uid, memberId, email, nowIso()).run();
}
export async function memberByIdentity(d: D1Database, provider: string, uid: string) {
  const r = await d.prepare('SELECT member_id FROM member_identities WHERE provider = ? AND uid = ?').bind(provider, uid).first<{ member_id: number }>();
  return r ? getMember(d, r.member_id) : null;
}
export async function identitiesOf(d: D1Database, memberId: number) {
  return ((await d.prepare('SELECT provider FROM member_identities WHERE member_id = ?').bind(memberId).all<{ provider: string }>()).results || []).map((r) => r.provider);
}
export async function touchLogin(d: D1Database, id: number) {
  await d.prepare('UPDATE members SET last_login_at = ? WHERE id = ?').bind(nowIso(), id).run();
}
export async function updateProfile(d: D1Database, id: number, p: { nickname: string; avatar: string; bio: string; marketing: boolean }) {
  await d.prepare('UPDATE members SET nickname = ?, avatar = ?, bio = ?, marketing = ? WHERE id = ?').bind(p.nickname, p.avatar, p.bio, p.marketing ? 1 : 0, id).run();
  if (p.bio.trim().length >= 10) await award(d, id, 'profile');
}
export async function setPassword(d: D1Database, id: number, password: string) {
  await d.prepare("UPDATE members SET password_hash = ?, reset_token = '', reset_expires = 0 WHERE id = ?").bind(await hashPassword(password), id).run();
}
/** 탈퇴: 개인정보를 지우고 닉네임을 익명화한다. 글·댓글은 '탈퇴한 회원'으로 남는다 */
export async function leaveMember(d: D1Database, id: number) {
  await d.batch([
    d.prepare("UPDATE members SET status = 'left', email = NULL, password_hash = '', nickname = ?, bio = '', avatar = '', reset_token = '', marketing = 0 WHERE id = ?").bind(`left_${id}_${Date.now().toString(36)}`, id),
    d.prepare('DELETE FROM member_identities WHERE member_id = ?').bind(id),
    d.prepare('DELETE FROM wishlists WHERE member_id = ?').bind(id),
  ]);
}

// ---------- 세션 ----------
const MEMBER_MAX_AGE = 60 * 60 * 24 * 30;
export async function loginCookies(ctx: { cookies: any; url: URL; locals: any }, m: { id: number; email: string | null; nickname: string }) {
  const env = ctx.locals?.runtime?.env || {};
  const token = await signSession(env, { t: 'member', id: m.id, email: m.email || '', name: m.nickname, exp: Date.now() + MEMBER_MAX_AGE * 1000 });
  const secure = ctx.url.protocol === 'https:';
  ctx.cookies.set(cookieName('member'), token, { path: '/', httpOnly: true, sameSite: 'lax', maxAge: MEMBER_MAX_AGE, secure });
  ctx.cookies.set(MEMBER_HINT_COOKIE, m.nickname, { path: '/', httpOnly: false, sameSite: 'lax', maxAge: MEMBER_MAX_AGE, secure });
}
export function logoutCookies(ctx: { cookies: any }) {
  ctx.cookies.delete(cookieName('member'), { path: '/' });
  ctx.cookies.delete(MEMBER_HINT_COOKIE, { path: '/' });
}
/** 로그인한 회원(없으면 null). 정지·탈퇴 회원은 null */
export async function currentMember(ctx: { cookies: any; locals: any }): Promise<{ d: D1Database | null; me: MemberRow | null }> {
  const d = await db(ctx.locals);
  const token = ctx.cookies.get(cookieName('member'))?.value;
  if (!d || !token) return { d, me: null };
  const env = ctx.locals?.runtime?.env || {};
  const s = await readSession(env, token, 'member');
  if (!s?.id) return { d, me: null };
  const me = await getMember(d, s.id);
  return { d, me: me && me.status === 'active' ? me : null };
}

// ---------- 포인트 ----------
/** 포인트 적립. 규칙(1회·하루 한도·중복 ref)에 걸리면 0을 돌려준다 */
export async function award(d: D1Database, memberId: number, reason: string, ref = '', customPts?: number): Promise<number> {
  const rule = POINT_RULES[reason];
  if (!rule) return 0;
  const pts = customPts ?? rule.pts;
  if (!pts) return 0;
  const day = kstDay();
  if (rule.once && (await d.prepare('SELECT 1 x FROM point_logs WHERE member_id = ? AND reason = ? LIMIT 1').bind(memberId, reason).first())) return 0;
  if (rule.uniqueRef && ref && (await d.prepare('SELECT 1 x FROM point_logs WHERE member_id = ? AND reason = ? AND ref = ? LIMIT 1').bind(memberId, reason, ref).first())) return 0;
  if (rule.perDay) {
    const n = (await d.prepare('SELECT COUNT(*) n FROM point_logs WHERE member_id = ? AND reason = ? AND day = ?').bind(memberId, reason, day).first<{ n: number }>())?.n || 0;
    if (n >= rule.perDay) return 0;
  }
  await d.batch([
    d.prepare('INSERT INTO point_logs (member_id, reason, points, ref, day, created_at) VALUES (?,?,?,?,?,?)').bind(memberId, reason, pts, ref, day, nowIso()),
    d.prepare('UPDATE members SET points = MAX(0, points + ?) WHERE id = ?').bind(pts, memberId),
  ]);
  // 등급이 올랐으면 알림
  if (pts > 0) {
    const after = (await d.prepare('SELECT points FROM members WHERE id = ?').bind(memberId).first<{ points: number }>())?.points || 0;
    const g1 = gradeOf(Math.max(0, after - pts)), g2 = gradeOf(after);
    if (g2.level > g1.level) await notify(d, memberId, 'grade', g2.key, '/me');
  }
  await checkBadges(d, memberId);
  return pts;
}
/** 글·댓글을 지우면 그때 받은 포인트를 회수한다 */
export async function revoke(d: D1Database, memberId: number, reason: string, ref: string) {
  const got = await d.prepare('SELECT points FROM point_logs WHERE member_id = ? AND reason = ? AND ref = ? LIMIT 1').bind(memberId, reason, ref).first<{ points: number }>();
  if (!got) return;
  if (await d.prepare("SELECT 1 x FROM point_logs WHERE member_id = ? AND reason = 'revoke' AND ref = ? LIMIT 1").bind(memberId, `${reason}:${ref}`).first()) return;
  await d.batch([
    d.prepare("INSERT INTO point_logs (member_id, reason, points, ref, day, created_at) VALUES (?, 'revoke', ?, ?, ?, ?)").bind(memberId, -got.points, `${reason}:${ref}`, kstDay(), nowIso()),
    d.prepare('UPDATE members SET points = MAX(0, points - ?) WHERE id = ?').bind(got.points, memberId),
  ]);
}
export async function pointLogs(d: D1Database, memberId: number, limit = 30) {
  return (await d.prepare('SELECT * FROM point_logs WHERE member_id = ? ORDER BY id DESC LIMIT ?').bind(memberId, limit).all<{ id: number; reason: string; points: number; ref: string; day: string; created_at: string }>()).results || [];
}

/** 출석(오늘의 쉼표). 연속 출석이면 streak를 올리고 7·30일마다 보너스 */
export async function checkin(d: D1Database, m: MemberRow) {
  const today = kstDay();
  if (m.last_checkin === today) return { done: false, streak: m.streak, pts: 0 };
  const streak = m.last_checkin === addDays(today, -1) ? m.streak + 1 : 1;
  await d.prepare('UPDATE members SET last_checkin = ?, streak = ?, best_streak = MAX(best_streak, ?) WHERE id = ?').bind(today, streak, streak, m.id).run();
  let pts = await award(d, m.id, 'checkin');
  if (streak % 7 === 0) pts += await award(d, m.id, 'streak7', `${today}`);
  if (streak % 30 === 0) pts += await award(d, m.id, 'streak30', `${today}`);
  await checkBadges(d, m.id);
  return { done: true, streak, pts };
}

// ---------- 뱃지 ----------
export async function badgesOf(d: D1Database, memberId: number) {
  return ((await d.prepare('SELECT badge, created_at FROM member_badges WHERE member_id = ? ORDER BY created_at').bind(memberId).all<{ badge: string; created_at: string }>()).results || []);
}
export async function checkBadges(d: D1Database, memberId: number) {
  const m = await getMember(d, memberId);
  if (!m) return;
  const res = await d.batch([
    d.prepare("SELECT COUNT(*) n, SUM(CASE WHEN board = 'spots' THEN 1 ELSE 0 END) spots, MAX(likes) maxlikes FROM posts WHERE member_id = ? AND status = 'visible'").bind(memberId),
    d.prepare("SELECT COUNT(*) n FROM comments WHERE member_id = ? AND status = 'visible'").bind(memberId),
    d.prepare("SELECT COUNT(*) n FROM reviews WHERE member_id = ? AND status = 'visible'").bind(memberId),
    d.prepare('SELECT COUNT(*) n FROM wishlists WHERE member_id = ?').bind(memberId),
    d.prepare("SELECT COUNT(*) n FROM point_logs WHERE member_id = ? AND reason = 'booking'").bind(memberId),
    d.prepare('SELECT badge FROM member_badges WHERE member_id = ?').bind(memberId),
  ]);
  const one = (i: number) => ((res[i].results || [])[0] || {}) as any;
  const have = new Set(((res[5].results || []) as any[]).map((r) => r.badge));
  const want: string[] = ['welcome'];
  if (m.created_at.slice(0, 10) <= EARLY_UNTIL) want.push('early');
  if (one(0).n >= 1) want.push('first_post');
  if (one(0).n >= 10) want.push('storyteller');
  if ((one(0).spots || 0) >= 3) want.push('scout');
  if ((one(0).maxlikes || 0) >= 10) want.push('loved');
  if (one(1).n >= 30) want.push('commenter');
  if (m.best_streak >= 7 || m.streak >= 7) want.push('streak7');
  if (m.best_streak >= 30 || m.streak >= 30) want.push('streak30');
  if (one(2).n >= 1) want.push('reviewer');
  if (one(3).n >= 5) want.push('explorer');
  if (one(4).n >= 1) want.push('resteler');
  if (one(4).n >= 5) want.push('regular');
  if (m.points >= 2000) want.push('forest');
  const add = want.filter((b) => !have.has(b));
  if (add.length) {
    await d.batch(add.map((b) => d.prepare('INSERT INTO member_badges (member_id, badge, created_at) VALUES (?,?,?) ON CONFLICT DO NOTHING').bind(memberId, b, nowIso())));
    for (const b of add) if (b !== 'welcome' && b !== 'early') await notify(d, memberId, 'badge', b, '/me');
  }
}

// ---------- 랭킹 ----------
export type RankRow = { id: number; nickname: string; avatar: string; points: number; pts: number; badges: number };
export async function ranking(d: D1Database, period: 'week' | 'month' | 'all', limit = 50): Promise<RankRow[]> {
  if (period === 'all') {
    return (await d.prepare("SELECT m.id, m.nickname, m.avatar, m.points, m.points pts, (SELECT COUNT(*) FROM member_badges b WHERE b.member_id = m.id) badges FROM members m WHERE m.status = 'active' AND m.points > 0 ORDER BY m.points DESC, m.id ASC LIMIT ?").bind(limit).all<RankRow>()).results || [];
  }
  const today = kstDay();
  const dow = new Date(today + 'T00:00:00Z').getUTCDay(); // 0=일
  const from = period === 'week' ? addDays(today, -((dow + 6) % 7)) : today.slice(0, 8) + '01';
  return (await d.prepare(`SELECT m.id, m.nickname, m.avatar, m.points, SUM(pl.points) pts, (SELECT COUNT(*) FROM member_badges b WHERE b.member_id = m.id) badges
    FROM point_logs pl JOIN members m ON m.id = pl.member_id WHERE pl.day >= ? AND m.status = 'active' GROUP BY m.id HAVING pts > 0 ORDER BY pts DESC, m.id ASC LIMIT ?`).bind(from, limit).all<RankRow>()).results || [];
}
export async function myRank(d: D1Database, m: MemberRow) {
  const r = await d.prepare("SELECT COUNT(*) + 1 n FROM members WHERE status = 'active' AND (points > ? OR (points = ? AND id < ?))").bind(m.points, m.points, m.id).first<{ n: number }>();
  return r?.n || 1;
}

// ---------- 찜 ----------
export async function toggleWish(d: D1Database, memberId: number, slug: string) {
  const has = await d.prepare('SELECT 1 x FROM wishlists WHERE member_id = ? AND space_slug = ?').bind(memberId, slug).first();
  if (has) { await d.prepare('DELETE FROM wishlists WHERE member_id = ? AND space_slug = ?').bind(memberId, slug).run(); return false; }
  await d.prepare('INSERT INTO wishlists (member_id, space_slug, created_at) VALUES (?,?,?)').bind(memberId, slug, nowIso()).run();
  await checkBadges(d, memberId);
  return true;
}
export async function wishSlugs(d: D1Database, memberId: number) {
  return ((await d.prepare('SELECT space_slug FROM wishlists WHERE member_id = ? ORDER BY created_at DESC').bind(memberId).all<{ space_slug: string }>()).results || []).map((r) => r.space_slug);
}
export async function spaceSocial(d: D1Database, slug: string, memberId = 0) {
  const res = await d.batch([
    d.prepare('SELECT COUNT(*) n FROM wishlists WHERE space_slug = ?').bind(slug),
    d.prepare("SELECT COUNT(*) n, AVG(rating) avg FROM reviews WHERE space_slug = ? AND status = 'visible'").bind(slug),
    d.prepare('SELECT 1 x FROM wishlists WHERE space_slug = ? AND member_id = ?').bind(slug, memberId),
    d.prepare("SELECT r.*, m.nickname, m.avatar, m.points mpoints, EXISTS(SELECT 1 FROM bookings b WHERE b.member_id = r.member_id AND b.space_slug = r.space_slug AND b.status = 'completed') verified FROM reviews r JOIN members m ON m.id = r.member_id WHERE r.space_slug = ? AND r.status = 'visible' ORDER BY r.id DESC LIMIT 30").bind(slug),
  ]);
  const one = (i: number) => ((res[i].results || [])[0] || {}) as any;
  return { wishes: one(0).n || 0, reviewCount: one(1).n || 0, rating: one(1).avg ? Math.round(one(1).avg * 10) / 10 : 0, wished: !!one(2).x, reviews: (res[3].results || []) as any[] };
}
/** 공간별 평점·후기 수(목록 표시용) */
export async function ratingMap(d: D1Database) {
  const rows = (await d.prepare("SELECT space_slug, COUNT(*) n, AVG(rating) avg FROM reviews WHERE status = 'visible' GROUP BY space_slug").all<{ space_slug: string; n: number; avg: number }>()).results || [];
  return Object.fromEntries(rows.map((r) => [r.space_slug, { n: r.n, avg: Math.round(r.avg * 10) / 10 }]));
}

// ---------- 후기 ----------
/** 내가 쓴 후기 목록 (마이 페이지) */
export async function reviewsOf(d: D1Database, memberId: number) {
  return ((await d.prepare("SELECT * FROM reviews WHERE member_id = ? AND status != 'deleted' ORDER BY id DESC LIMIT 30").bind(memberId).all()).results || []) as any[];
}
/** 공간 페이지에 보여 줄 호스트 공개 소개 (연락처·이메일은 넣지 않는다) */
export async function hostPublic(d: D1Database, hostId: number | null) {
  if (!hostId) return null;
  const h = await d.prepare('SELECT id, name, company, created_at, approved_at, profile_json FROM hosts WHERE id = ?').bind(hostId).first<any>();
  if (!h) return null;
  let pr: any = {}; try { pr = JSON.parse(h.profile_json || '{}'); } catch { pr = {}; }
  const since = String(h.approved_at || h.created_at || '').slice(0, 7);
  return { id: h.id as number, name: (pr.publicName || h.company || h.name || '') as string, intro: String(pr.publicIntro || '').slice(0, 600), langs: String(pr.langs || '').slice(0, 80), since };
}
export async function saveReview(d: D1Database, memberId: number, slug: string, rating: number, body: string, lang: Locale | string) {
  const r = Math.max(1, Math.min(5, Math.round(rating) || 5));
  await d.prepare("INSERT INTO reviews (space_slug, member_id, rating, body, lang, status, created_at) VALUES (?,?,?,?,?,'visible',?) ON CONFLICT(space_slug, member_id) DO UPDATE SET rating = excluded.rating, body = excluded.body, lang = excluded.lang")
    .bind(slug, memberId, r, body.slice(0, 1500), lang, nowIso()).run();
  await award(d, memberId, 'review', slug);
}
export async function deleteReview(d: D1Database, memberId: number, slug: string) {
  await d.prepare('DELETE FROM reviews WHERE member_id = ? AND space_slug = ?').bind(memberId, slug).run();
  await revoke(d, memberId, 'review', slug);
}

/** 이용 완료된 예약에 포인트 지급 (호스트·관리자가 '이용 완료'로 바꿀 때 호출) */
export async function onBookingCompleted(d: D1Database, booking: { code: string; member_id?: number | null }) {
  if (booking.member_id) await award(d, booking.member_id, 'booking', booking.code);
}

// ---------- 관리자 ----------
export async function listMembers(d: D1Database, opts: { q?: string; status?: string; sort?: string; limit?: number; offset?: number } = {}) {
  const where: string[] = ["status != 'left'"]; const args: any[] = [];
  if (opts.q) { where.push('(nickname LIKE ? OR email LIKE ?)'); args.push(`%${opts.q}%`, `%${opts.q}%`); }
  if (opts.status) { where.push('status = ?'); args.push(opts.status); }
  const order = opts.sort === 'points' ? 'points DESC' : opts.sort === 'login' ? 'last_login_at DESC' : 'id DESC';
  const rows = (await d.prepare(`SELECT m.*, (SELECT COUNT(*) FROM posts p WHERE p.member_id = m.id AND p.status != 'deleted') post_count, (SELECT COUNT(*) FROM comments c WHERE c.member_id = m.id AND c.status != 'deleted') comment_count,
    (SELECT GROUP_CONCAT(provider) FROM member_identities i WHERE i.member_id = m.id) providers FROM members m WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ? OFFSET ?`).bind(...args, opts.limit || 100, opts.offset || 0).all<MemberRow & { post_count: number; comment_count: number; providers: string | null }>()).results || [];
  const total = (await d.prepare(`SELECT COUNT(*) n FROM members m WHERE ${where.join(' AND ')}`).bind(...args).first<{ n: number }>())?.n || 0;
  return { rows, total };
}
export async function memberStats(d: D1Database) {
  const today = kstDay();
  const res = await d.batch([
    d.prepare("SELECT COUNT(*) n FROM members WHERE status = 'active'"),
    d.prepare("SELECT COUNT(*) n FROM members WHERE status != 'left' AND date(datetime(created_at, '+9 hours')) = ?").bind(today),
    d.prepare("SELECT COUNT(*) n FROM members WHERE status != 'left' AND date(datetime(created_at, '+9 hours')) >= ?").bind(addDays(today, -6)),
    d.prepare("SELECT COUNT(*) n FROM posts WHERE status = 'visible'"),
    d.prepare("SELECT COUNT(*) n FROM reports WHERE status = 'open'"),
    d.prepare('SELECT COUNT(DISTINCT member_id) n FROM point_logs WHERE day >= ?').bind(addDays(today, -6)),
  ]);
  const n = (i: number) => (((res[i].results || [])[0] || {}) as any).n || 0;
  return { members: n(0), today: n(1), week: n(2), posts: n(3), openReports: n(4), activeWeek: n(5) };
}

/** 공지 글 작성자로 쓰는 공식 계정 (없으면 만든다) */
export async function officialMember(d: D1Database) {
  const m = await d.prepare("SELECT * FROM members WHERE nickname = 'RESTEL'").first<MemberRow>();
  if (m) return m;
  const now = nowIso();
  const r = await d.prepare("INSERT INTO members (email, nickname, avatar, lang, status, agreed_at, created_at, bio) VALUES (NULL, 'RESTEL', '📌', 'ko', 'active', ?, ?, '레스텔 운영팀')").bind(now, now).run();
  return (await getMember(d, r.meta.last_row_id as number))!;
}
export async function setMemberStatus(d: D1Database, id: number, status: 'active' | 'suspended', note?: string) {
  if (note !== undefined) await d.prepare('UPDATE members SET status = ?, admin_note = ? WHERE id = ?').bind(status, note, id).run();
  else await d.prepare('UPDATE members SET status = ? WHERE id = ?').bind(status, id).run();
}
