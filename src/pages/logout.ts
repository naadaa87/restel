import type { APIRoute } from 'astro';
import { logoutCookies } from '@/lib/members';
import { isLocale, localizePath } from '@/i18n';
export const prerender = false;
export const POST: APIRoute = async (ctx) => {
  logoutCookies(ctx as any);
  const fd = await ctx.request.formData().catch(() => null);
  const l = String(fd?.get('lang') || 'ko');
  return ctx.redirect(localizePath('/', isLocale(l) ? l : 'ko'), 303);
};
export const GET: APIRoute = (ctx) => ctx.redirect('/', 302);
