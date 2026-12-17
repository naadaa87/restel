// 공개 페이지의 폼 처리(예약 요청·문의·요청 조회)
import type { Locale } from '@/config/site';
import { site } from '@/config/site';
import { localizePath } from '@/i18n';
import { db, createBooking, createInquiry, getBookingByCode, listMessages, addMessage, updateBookingStatus, normalizeContact, getHost, audit } from './db';
import { estimate, isClosedDate, type SpaceView } from './spaces';
import { hostPayment } from './portal';
import { sendMail, notifyAdmin, bookingSummaryText } from './email';
import { sameOrigin, readSession, getCookie, cookieName } from './auth';

export type BookResult = { errors: string[]; values: Record<string, string>; dbUnavailable?: boolean };

const str = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();

export async function verifyTurnstile(env: any, request: Request, fd: FormData): Promise<boolean> {
  if (!env?.TURNSTILE_SECRET) return true;
  const token = str(fd, 'cf-turnstile-response');
  if (!token) return false;
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: env.TURNSTILE_SECRET, response: token, remoteip: request.headers.get('CF-Connecting-IP') }),
    });
    const j: any = await r.json();
    return !!j.success;
  } catch { return false; }
}

export async function handleBookingPost(ctx: { request: Request; locals: any; redirect: (url: string, status?: number) => Response }, lang: Locale, space: SpaceView, t: any): Promise<BookResult | Response> {
  const env = ctx.locals?.runtime?.env || {};
  const fd = await ctx.request.formData();
  const values: Record<string, string> = {};
  for (const k of ['session', 'date', 'start', 'people', 'name', 'contact', 'email', 'lang', 'note']) values[k] = str(fd, k);
  const errors: string[] = [];
  if (!sameOrigin(ctx.request)) errors.push('Invalid origin');
  if (!(await verifyTurnstile(env, ctx.request, fd))) errors.push('Bot check failed');
  if (fd.get('website')) errors.push('spam'); // honeypot
  const ses = space.sessions.find((s) => s.code === values.session);
  if (!ses) errors.push(t.book.session);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(values.date)) errors.push(t.book.date);
  else {
    const todayKst = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
    if (values.date < todayKst) errors.push(t.book.pastDate || t.book.date);
    else if (isClosedDate(space, values.date)) errors.push(t.book.closedDate || t.book.date);
  }
  if (!/^\d{2}:\d{2}$/.test(values.start)) errors.push(t.book.start);
  const people = Math.max(1, Math.min(Number(values.people || 2), space.capacityMax));
  if (!values.name) errors.push(t.book.name);
  if (!values.contact && !values.email) errors.push(t.book.contactOrEmail);
  if (values.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(values.email)) errors.push(t.book.email);
  if (!fd.get('consent1') || !fd.get('consent2') || !fd.get('consent3')) errors.push(t.book.consent1);
  if (errors.length) return { errors, values };

  const d = await db(ctx.locals);
  if (!d) return { errors: [t.book.dbUnavailable], values, dbUnavailable: true };
  const est = ses ? estimate(space, ses.code, people, values.date) : 0;
  const { code } = await createBooking(d, {
    space_slug: space.slug, space_name: space.name, host_id: space.hostId, session_code: values.session, date: values.date, start_time: values.start,
    people, name: values.name.slice(0, 80), phone: values.contact.slice(0, 40), email: values.email.slice(0, 120), lang: values.lang || lang, note: values.note.slice(0, 1000), est_amount: est,
  });
  // 로그인한 회원의 요청이면 회원과 연결한다(이용 완료 시 쉼표 지급)
  try { const ms = await readSession(env, getCookie(ctx.request, cookieName('member')), 'member'); if (ms?.id) await d.prepare('UPDATE bookings SET member_id = ? WHERE code = ?').bind(ms.id, code).run(); } catch {}
  await audit(d, 'customer', 'booking.request', code, `${space.slug} ${values.date} ${values.start}`);
  // 알림: 운영자 + 호스트(파트너) + 고객(이메일이 있을 때)
  const summary = bookingSummaryText({ code, space_name: space.name, session_code: values.session, date: values.date, start_time: values.start, people, name: values.name, phone: values.contact, email: values.email, note: values.note, lang: values.lang || lang }, env.SITE_URL || site.url);
  const tasks: Promise<any>[] = [notifyAdmin(env, `새 예약 요청 ${code} · ${space.name}`, summary)];
  if (space.hostId) {
    const h = await getHost(d, space.hostId);
    if (h?.email) tasks.push(sendMail(env, { to: h.email, subject: `[RESTEL] 새 예약 요청 ${code} · ${space.name}`, text: summary + '\n\n호스트 포털: ' + (env.SITE_URL || site.url) + '/host/bookings' }));
  }
  if (values.email) {
    tasks.push(sendMail(env, { to: values.email, subject: `RESTEL · ${t.book.done.title} (${code})`, text: `${t.book.done.body.replace('{code}', code)}\n\n${(env.SITE_URL || site.url)}${localizePath('/my', lang)}?code=${code}\n\n${t.common.notLodging}` }));
  }
  await Promise.allSettled(tasks);
  return ctx.redirect(localizePath(`/book/done/${code}`, lang), 303);
}

export async function handleContactPost(ctx: { request: Request; locals: any }, t: any): Promise<{ done: boolean; error?: string; values: Record<string, string> }> {
  const env = ctx.locals?.runtime?.env || {};
  const fd = await ctx.request.formData();
  const values: Record<string, string> = {};
  for (const k of ['name', 'email', 'phone', 'topic', 'message']) values[k] = str(fd, k);
  if (!sameOrigin(ctx.request) || fd.get('website') || !(await verifyTurnstile(env, ctx.request, fd))) return { done: false, error: t.book.error, values };
  if (!values.name || !values.message || (!values.email && !values.phone)) return { done: false, error: t.book.contactOrEmail, values };
  const d = await db(ctx.locals);
  if (!d) return { done: false, error: t.book.dbUnavailable, values };
  await createInquiry(d, { kind: 'contact', name: values.name.slice(0, 80), email: values.email.slice(0, 120), phone: values.phone.slice(0, 40), topic: values.topic.slice(0, 40), message: values.message.slice(0, 3000) });
  await notifyAdmin(env, `새 문의 (${values.topic || 'contact'}) · ${values.name}`, `${values.name} / ${values.email} / ${values.phone}\n\n${values.message}`);
  return { done: true, values: {} };
}

/** 레스텔 스테이(오픈 예정) 사전 알림 신청 — 문의함에 topic 'stay'로 쌓는다 */
export async function handleStayPost(ctx: { request: Request; locals: any }, lang: Locale): Promise<{ done: boolean; error?: string; values: Record<string, string> }> {
  const env = ctx.locals?.runtime?.env || {};
  const { getStay } = await import('@/lib/stay');
  const s = getStay(lang);
  const fd = await ctx.request.formData();
  const values: Record<string, string> = {};
  for (const k of ['name', 'email', 'when', 'people', 'lang', 'message']) values[k] = str(fd, k);
  const okEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email);
  if (!sameOrigin(ctx.request) || fd.get('website') || !okEmail || !fd.get('consent') || !(await verifyTurnstile(env, ctx.request, fd))) return { done: false, error: s.form.error, values };
  const d = await db(ctx.locals);
  if (!d) return { done: false, error: s.form.error, values };
  const message = `[RESTEL STAY 사전 알림]\n희망 시기: ${values.when || '-'}\n인원: ${values.people || '-'}\n안내 언어: ${values.lang || lang}\n페이지 언어: ${lang}\n\n${values.message || ''}`.slice(0, 3000);
  await createInquiry(d, { kind: 'contact', name: (values.name || '-').slice(0, 80), email: values.email.slice(0, 120), phone: '', topic: 'stay', message });
  await notifyAdmin(env, `레스텔 스테이 알림 신청 · ${values.email}`, message);
  return { done: true, values: {} };
}

export async function handleMyRequest(ctx: { request: Request; locals: any; url: URL }, t: any) {
  const d = await db(ctx.locals);
  let code = ctx.url.searchParams.get('code') || '';
  let contact = ctx.url.searchParams.get('contact') || '';
  let action = '';
  let body = '';
  if (ctx.request.method === 'POST') {
    const fd = await ctx.request.formData();
    code = str(fd, 'code') || code; contact = str(fd, 'contact') || contact; action = str(fd, 'action'); body = str(fd, 'body');
    if (!sameOrigin(ctx.request)) action = '';
  }
  const out: any = { code, contact, booking: null, messages: [], notFound: false, dbUnavailable: !d, posted: false };
  if (!d || !code) return out;
  const b = await getBookingByCode(d, code);
  if (!b) { out.notFound = true; return out; }
  // 연락처 확인: 조회 링크(이메일로 받은 code만)로도 열리도록 contact가 비어 있으면 허용하되, 메시지·취소는 contact 일치 필요
  const key = normalizeContact(contact);
  const matches = key && b.contact_key.split('|').includes(key);
  if (contact && !matches) { out.notFound = true; return out; }
  if (action === 'message' && body && matches) {
    await addMessage(d, b.id, 'customer', body.slice(0, 2000));
    out.posted = true;
    const env = ctx.locals?.runtime?.env || {};
    await notifyAdmin(env, `고객 메시지 ${b.code}`, body);
    if (b.host_id) { const h = await getHost(d, b.host_id); if (h?.email) await sendMail(env, { to: h.email, subject: `[RESTEL] 고객 메시지 ${b.code}`, text: body + `\n\n${site.url}/host/bookings/${b.id}` }); }
  }
  if (action === 'cancel' && matches && (b.status === 'requested' || b.status === 'confirmed')) {
    await updateBookingStatus(d, b.id, 'cancelled');
    await addMessage(d, b.id, 'customer', '[cancelled by customer]');
    await audit(d, 'customer', 'booking.cancel', b.code);
    b.status = 'cancelled';
  }
  out.booking = b; out.messages = await listMessages(d, b.id); out.canAct = !!matches;
  // 결제 안내(파트너 공간은 호스트 설정, 직영은 메시지로 안내)
  if (b.status === 'confirmed' || b.status === 'completed') {
    const amount = b.amount_due || b.est_amount || 0;
    let pay: any = { status: b.payment_status, method: b.payment_method, amount, paidAmount: b.paid_amount, refundAmount: b.refund_amount };
    if (b.host_id) { const h = await getHost(d, b.host_id); const hp = hostPayment(h); if (b.payment_method === 'transfer') Object.assign(pay, { bank: hp.bank, holder: hp.holder, account: hp.account, deadlineHours: hp.deadlineHours }); if (b.payment_method === 'onsite') pay.onsiteNote = hp.onsiteNote; pay.refundPolicy = hp.refundPolicy; }
    out.payment = pay;
  }
  return out;
}

/** 공간 상세의 회원 기능: 찜 · 후기 · 호스트 문의 */
export async function handleSpacePost(ctx: { request: Request; locals: any; cookies: any; redirect: (url: string, status?: number) => Response }, lang: Locale, space: SpaceView): Promise<Response> {
  const env = ctx.locals?.runtime?.env || {};
  const { currentMember, toggleWish, saveReview, deleteReview } = await import('@/lib/members');
  const { getPlatform } = await import('@/lib/platform');
  const back = localizePath(`/spaces/${space.slug}`, lang);
  const go = (q: string, hash = '') => ctx.redirect(`${back}${q ? '?' + q : ''}${hash}`, 303);
  const fd = await ctx.request.formData();
  const op = str(fd, 'op');
  if (!sameOrigin(ctx.request)) return go('');
  const { d, me } = await currentMember(ctx as any);
  if (!d) return go('e=db');
  const login = () => ctx.redirect(localizePath('/login', lang) + '?next=' + encodeURIComponent(back), 303);
  if (op === 'wish') { if (!me) return login(); await toggleWish(d, me.id, space.slug); return go('', '#wish'); }
  if (op === 'review') {
    if (!me) return login();
    const body = str(fd, 'body');
    if (body.length < 10) return go('e=short', '#reviews');
    await saveReview(d, me.id, space.slug, Number(fd.get('rating')) || 5, body, lang);
    if (space.hostId) { try { const h = await getHost(d, space.hostId); if (h?.email) await sendMail(env, { to: h.email, subject: `[RESTEL] 새 후기 · ${space.name}`, text: `${'★'.repeat(Math.max(1, Math.min(5, Number(fd.get('rating')) || 5)))}\n${body}\n\n답글 달기: ${site.url}/host/reviews` }); } catch { /* 메일 실패는 무시 */ } }
    return go('ok=review', '#reviews');
  }
  if (op === 'delreview') { if (!me) return login(); await deleteReview(d, me.id, space.slug); return go('', '#reviews'); }
  if (op === 'inquiry') {
    const name = str(fd, 'name').slice(0, 80), email = str(fd, 'email').slice(0, 120), message = str(fd, 'message').slice(0, 2000);
    if (fd.get('website') || !name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || message.length < 5 || !fd.get('consent') || !(await verifyTurnstile(env, ctx.request, fd))) return go('e=inquiry', '#inquiry');
    const id = await createInquiry(d, { kind: 'space', name, email, phone: '', topic: space.kind === 'stay' ? 'stay-booking' : 'space', message: `[${space.name}] (${lang})\n${message}`, host_id: space.hostId, space_slug: space.slug, member_id: me?.id ?? null });
    const p = getPlatform('ko');
    await notifyAdmin(env, `공간 문의 · ${space.name}`, `${name} <${email}>\n\n${message}\n\n${site.url}/admin/inquiries/${id}`);
    if (space.hostId) { const h = await getHost(d, space.hostId); if (h?.email) await sendMail(env, { to: h.email, subject: `[RESTEL] ${p.space.inquiry} · ${space.name}`, text: `${name}\n\n${message}\n\n답변: ${site.url}/host/inquiries`, replyTo: email }); }
    return go('ok=inquiry', '#inquiry');
  }
  return go('');
}
