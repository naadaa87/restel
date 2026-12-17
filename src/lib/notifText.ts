// 알림 한 줄 문구(언어별)
import { fmt } from './text';
import type { NotifRow } from './notify';

export function notifText(p: any, r: NotifRow): string {
  const t = p.ux.notif.types;
  if (r.type === 'badge') return fmt(t.badge, { x: p.badges?.[r.text]?.name || r.text });
  if (r.type === 'grade') return fmt(t.grade, { x: p.grades?.[r.text] || r.text });
  if (r.type === 'booking') { const [st, code] = r.text.split(':'); return fmt(t['booking_' + st] || t.booking_confirmed, { x: code || '' }); }
  return fmt(t[r.type] || '{x}', { x: r.text });
}
