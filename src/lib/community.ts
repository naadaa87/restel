// 커뮤니티 — 게시판 · 글 · 댓글 · 좋아요 · 신고
import { nowIso } from './text';
import { notify } from './notify';
import { award, revoke, checkBadges } from './members';
import { kstDay } from './analytics';

export const BOARDS = [
  { key: 'notice', icon: '📌', adminOnly: true, ko: '공지' },
  { key: 'talk', icon: '💬', adminOnly: false, ko: '쉼 이야기' },
  { key: 'tips', icon: '🍵', adminOnly: false, ko: '쉼 노하우' },
  { key: 'spots', icon: '🧭', adminOnly: false, ko: '쉼터 추천·제보' },
  { key: 'qna', icon: '❓', adminOnly: false, ko: '질문·답변' },
] as const;
export type BoardKey = (typeof BOARDS)[number]['key'];
export const isBoard = (s: string): s is BoardKey => BOARDS.some((b) => b.key === s);
export const PAGE_SIZE = 20;
export const LIMITS = { title: 80, body: 5000, comment: 800, postsPerDay: 10, commentsPerDay: 60 };

export type PostRow = {
  id: number; board: string; member_id: number; title: string; body: string; lang: string; status: 'visible' | 'hidden' | 'deleted'; pinned: number;
  views: number; likes: number; comments: number; space_slug: string; created_at: string; updated_at: string;
  nickname?: string; avatar?: string; mpoints?: number; mstatus?: string;
};
export type CommentRow = { id: number; post_id: number; member_id: number; body: string; status: string; created_at: string; nickname?: string; avatar?: string; mpoints?: number; mstatus?: string };

const POST_SELECT = 'SELECT p.*, m.nickname, m.avatar, m.points mpoints, m.status mstatus FROM posts p JOIN members m ON m.id = p.member_id';

export async function listPosts(d: D1Database, opts: { board?: string; page?: number; q?: string; memberId?: number; includeHidden?: boolean; size?: number; lang?: string }) {
  const where: string[] = [opts.includeHidden ? "p.status != 'deleted'" : "p.status = 'visible'"]; const args: any[] = [];
  if (opts.board) { where.push('p.board = ?'); args.push(opts.board); }
  if (opts.memberId) { where.push('p.member_id = ?'); args.push(opts.memberId); }
  if (opts.q) { where.push('(p.title LIKE ? OR p.body LIKE ?)'); args.push(`%${opts.q}%`, `%${opts.q}%`); }
  const size = opts.size || PAGE_SIZE; const page = Math.max(1, opts.page || 1);
  const w = where.join(' AND ');
  const [rows, cnt] = await d.batch([
    // 공지 게시판은 보는 사람의 언어로 쓴 글을 먼저 보여 준다
    opts.board === 'notice' && opts.lang
      ? d.prepare(`${POST_SELECT} WHERE ${w} ORDER BY CASE WHEN p.lang = ? THEN 0 ELSE 1 END, p.pinned DESC, p.id DESC LIMIT ? OFFSET ?`).bind(...args, opts.lang, size, (page - 1) * size)
      : d.prepare(`${POST_SELECT} WHERE ${w} ORDER BY p.pinned DESC, p.id DESC LIMIT ? OFFSET ?`).bind(...args, size, (page - 1) * size),
    d.prepare(`SELECT COUNT(*) n FROM posts p WHERE ${w}`).bind(...args),
  ]);
  const total = (((cnt.results || [])[0] || {}) as any).n || 0;
  return { rows: (rows.results || []) as PostRow[], total, page, pages: Math.max(1, Math.ceil(total / size)) };
}
export async function latestPosts(d: D1Database, limit = 8) {
  return ((await d.prepare(`${POST_SELECT} WHERE p.status = 'visible' AND p.board != 'notice' ORDER BY p.id DESC LIMIT ?`).bind(limit).all()).results || []) as PostRow[];
}
export async function popularPosts(d: D1Database, limit = 5) {
  const since = new Date(Date.now() - 14 * 86400000).toISOString();
  return ((await d.prepare(`${POST_SELECT} WHERE p.status = 'visible' AND p.board != 'notice' AND p.created_at >= ? ORDER BY (p.likes * 3 + p.comments * 2 + p.views / 10) DESC, p.id DESC LIMIT ?`).bind(since, limit).all()).results || []) as PostRow[];
}
export async function boardCounts(d: D1Database) {
  const rows = (await d.prepare("SELECT board, COUNT(*) n FROM posts WHERE status = 'visible' GROUP BY board").all<{ board: string; n: number }>()).results || [];
  return Object.fromEntries(rows.map((r) => [r.board, r.n])) as Record<string, number>;
}
export async function getPost(d: D1Database, id: number) {
  return ((await d.prepare(`${POST_SELECT} WHERE p.id = ?`).bind(id).first()) as PostRow | null) || null;
}
export async function createPost(d: D1Database, memberId: number, p: { board: string; title: string; body: string; lang: string; space_slug?: string }) {
  const today = (await d.prepare("SELECT COUNT(*) n FROM posts WHERE member_id = ? AND date(datetime(created_at, '+9 hours')) = ?").bind(memberId, kstDay()).first<{ n: number }>())?.n || 0;
  if (today >= LIMITS.postsPerDay) return { id: 0, limited: true };
  const now = nowIso();
  const r = await d.prepare("INSERT INTO posts (board, member_id, title, body, lang, status, space_slug, created_at, updated_at) VALUES (?,?,?,?,?,'visible',?,?,?)")
    .bind(p.board, memberId, p.title.slice(0, LIMITS.title), p.body.slice(0, LIMITS.body), p.lang, p.space_slug || '', now, now).run();
  const id = r.meta.last_row_id as number;
  if (p.board !== 'notice') await award(d, memberId, 'post', String(id));
  return { id, limited: false };
}
export async function updatePost(d: D1Database, id: number, p: { board: string; title: string; body: string }) {
  await d.prepare('UPDATE posts SET board = ?, title = ?, body = ?, updated_at = ? WHERE id = ?').bind(p.board, p.title.slice(0, LIMITS.title), p.body.slice(0, LIMITS.body), nowIso(), id).run();
}
export async function setPostStatus(d: D1Database, post: PostRow, status: 'visible' | 'hidden' | 'deleted') {
  await d.prepare('UPDATE posts SET status = ?, updated_at = ? WHERE id = ?').bind(status, nowIso(), post.id).run();
  if (status !== 'visible') await revoke(d, post.member_id, 'post', String(post.id));
}
export async function setPinned(d: D1Database, id: number, pinned: boolean) {
  await d.prepare('UPDATE posts SET pinned = ? WHERE id = ?').bind(pinned ? 1 : 0, id).run();
}
export async function addView(d: D1Database, id: number) {
  await d.prepare('UPDATE posts SET views = views + 1 WHERE id = ?').bind(id).run();
}

// ---------- 좋아요 ----------
export async function toggleLike(d: D1Database, post: PostRow, memberId: number) {
  if (post.member_id === memberId) return { liked: false, self: true };
  const has = await d.prepare('SELECT 1 x FROM post_likes WHERE post_id = ? AND member_id = ?').bind(post.id, memberId).first();
  if (has) {
    await d.batch([
      d.prepare('DELETE FROM post_likes WHERE post_id = ? AND member_id = ?').bind(post.id, memberId),
      d.prepare('UPDATE posts SET likes = MAX(0, likes - 1) WHERE id = ?').bind(post.id),
    ]);
    return { liked: false, self: false };
  }
  await d.batch([
    d.prepare('INSERT INTO post_likes (post_id, member_id, created_at) VALUES (?,?,?)').bind(post.id, memberId, nowIso()),
    d.prepare('UPDATE posts SET likes = likes + 1 WHERE id = ?').bind(post.id),
  ]);
  await award(d, post.member_id, 'liked', `${post.id}:${memberId}`);
  await checkBadges(d, post.member_id);
  return { liked: true, self: false };
}
export async function hasLiked(d: D1Database, postId: number, memberId: number) {
  return !!(await d.prepare('SELECT 1 x FROM post_likes WHERE post_id = ? AND member_id = ?').bind(postId, memberId).first());
}

// ---------- 댓글 ----------
export async function listComments(d: D1Database, postId: number, includeHidden = false) {
  return ((await d.prepare(`SELECT c.*, m.nickname, m.avatar, m.points mpoints, m.status mstatus FROM comments c JOIN members m ON m.id = c.member_id WHERE c.post_id = ? AND ${includeHidden ? "c.status != 'deleted'" : "c.status = 'visible'"} ORDER BY c.id ASC LIMIT 500`).bind(postId).all()).results || []) as CommentRow[];
}
export async function addComment(d: D1Database, post: PostRow, memberId: number, body: string) {
  const today = (await d.prepare("SELECT COUNT(*) n FROM comments WHERE member_id = ? AND date(datetime(created_at, '+9 hours')) = ?").bind(memberId, kstDay()).first<{ n: number }>())?.n || 0;
  if (today >= LIMITS.commentsPerDay) return 0;
  const r = await d.prepare("INSERT INTO comments (post_id, member_id, body, status, created_at) VALUES (?,?,?,'visible',?)").bind(post.id, memberId, body.slice(0, LIMITS.comment), nowIso()).run();
  await d.prepare("UPDATE posts SET comments = (SELECT COUNT(*) FROM comments WHERE post_id = ? AND status = 'visible') WHERE id = ?").bind(post.id, post.id).run();
  const id = r.meta.last_row_id as number;
  if (post.member_id !== memberId) { await award(d, memberId, 'comment', String(id)); await notify(d, post.member_id, 'comment', post.title, `/community/post/${post.id}`); } // 자기 글에 단 댓글은 포인트·알림 없음
  else await checkBadges(d, memberId);
  return id;
}
export async function getComment(d: D1Database, id: number) {
  return (await d.prepare('SELECT * FROM comments WHERE id = ?').bind(id).first<CommentRow>()) || null;
}
export async function setCommentStatus(d: D1Database, c: CommentRow, status: 'visible' | 'hidden' | 'deleted') {
  await d.prepare('UPDATE comments SET status = ? WHERE id = ?').bind(status, c.id).run();
  await d.prepare("UPDATE posts SET comments = (SELECT COUNT(*) FROM comments WHERE post_id = ? AND status = 'visible') WHERE id = ?").bind(c.post_id, c.post_id).run();
  if (status !== 'visible') await revoke(d, c.member_id, 'comment', String(c.id));
}

// ---------- 신고 ----------
export async function report(d: D1Database, memberId: number, type: 'post' | 'comment' | 'review', targetId: number, reason: string) {
  const dup = await d.prepare("SELECT 1 x FROM reports WHERE member_id = ? AND target_type = ? AND target_id = ? AND status = 'open'").bind(memberId, type, targetId).first();
  if (dup) return false;
  await d.prepare("INSERT INTO reports (target_type, target_id, member_id, reason, status, created_at) VALUES (?,?,?,?, 'open', ?)").bind(type, targetId, memberId, reason.slice(0, 300), nowIso()).run();
  return true;
}
export async function listReports(d: D1Database, status = 'open') {
  return (await d.prepare(`SELECT r.*, m.nickname reporter,
    CASE r.target_type WHEN 'post' THEN (SELECT title FROM posts WHERE id = r.target_id) WHEN 'comment' THEN (SELECT body FROM comments WHERE id = r.target_id) ELSE (SELECT body FROM reviews WHERE id = r.target_id) END excerpt,
    CASE r.target_type WHEN 'comment' THEN (SELECT post_id FROM comments WHERE id = r.target_id) ELSE r.target_id END post_id
    FROM reports r LEFT JOIN members m ON m.id = r.member_id WHERE r.status = ? ORDER BY r.id DESC LIMIT 200`).bind(status).all<any>()).results || [];
}
export async function closeReport(d: D1Database, id: number) {
  await d.prepare("UPDATE reports SET status = 'closed' WHERE id = ?").bind(id).run();
}

export function excerpt(s: string, n = 120) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n) + '…' : t;
}
