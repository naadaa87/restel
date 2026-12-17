// 하단 사업자 표시용 공개 정보(관리자 > 설정에서 입력). 정적 페이지에서도 최신 값을 보여 주려고 따로 불러온다
import type { APIRoute } from 'astro';
import { db, getSettings } from '@/lib/db';
import { site } from '@/config/site';

export const prerender = false;
const BIZ_KEYS = ['biz_company', 'biz_ceo', 'biz_reg_no', 'biz_mail_order_no', 'biz_address', 'biz_phone', 'biz_email', 'biz_privacy_officer'] as const;
export const GET: APIRoute = async (ctx) => {
  const out: Record<string, string> = { biz_company: site.business.company, biz_ceo: site.business.ceo, biz_reg_no: site.business.regNo, biz_mail_order_no: site.business.mailOrderNo, biz_address: site.business.address };
  try { const d = await db(ctx.locals); if (d) { const s = await getSettings(d) as Record<string, string>; for (const k of BIZ_KEYS) if (s[k]) out[k] = s[k]; } } catch { /* noop */ }
  return new Response(JSON.stringify(out), { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=600' } });
};
