// 회원 알림: 내 글의 댓글, 문의·후기 답변, 새 뱃지·등급
import { nowIso } from './text';

export type NotifType = 'comment' | 'inquiry_reply' | 'review_reply' | 'badge' | 'grade' | 'booking';
export type NotifRow = { id: number; member_id: number; type: NotifType; text: string; url: string; read_at: string | null; created_at: string };

export async function notify(d: D1Database, memberId: number | null | undefined, type: NotifType, text: string, url: string) {
  if (!memberId) return;
  try {
    await d.prepare('INSERT INTO notifications (member_id, type, text, url, created_at) VALUES (?,?,?,?,?)').bind(memberId, type, text.slice(0, 120), url, nowIso()).run();
    // 회원당 최근 100개만 보관
    await d.prepare('DELETE FROM notifications WHERE member_id = ? AND id NOT IN (SELECT id FROM notifications WHERE member_id = ? ORDER BY id DESC LIMIT 100)').bind(memberId, memberId).run();
  } catch { /* 알림 실패가 본 동작을 막지 않게 한다 */ }
}
export async function listNotifs(d: D1Database, memberId: number, limit = 50) {
  return ((await d.prepare('SELECT * FROM notifications WHERE member_id = ? ORDER BY id DESC LIMIT ?').bind(memberId, limit).all()).results || []) as NotifRow[];
}
export async function unreadCount(d: D1Database, memberId: number) {
  return (await d.prepare('SELECT COUNT(*) n FROM notifications WHERE member_id = ? AND read_at IS NULL').bind(memberId).first<{ n: number }>())?.n || 0;
}
export async function markAllRead(d: D1Database, memberId: number) {
  await d.prepare('UPDATE notifications SET read_at = ? WHERE member_id = ? AND read_at IS NULL').bind(nowIso(), memberId).run();
}
