import type { APIRoute } from 'astro';
import { site } from '@/config/site';
import { localizePath } from '@/i18n';
import { getPlatform, THEMES } from '@/lib/platform';
import { allArticles } from '@/lib/journal';

export const prerender = true;

// AI 답변 엔진용 전문: 정의(쉼 사전) · 테마 설명 · 자주 묻는 질문을 영어와 한국어로 한 파일에 모은다
export const GET: APIRoute = async () => {
  const out: string[] = ['# RESTEL (레스텔) — full reference', '', `Source: ${site.url} · Short version: ${site.url}/llms.txt`, 'RESTEL is not a medical service and makes no treatment or efficacy claims. Hourly RESTEL spaces are rest space rentals, not lodging; overnight rests are listed only as RESTEL STAY at facilities registered under Korean law.', ''];
  for (const lang of ['en', 'ko'] as const) {
    const p = getPlatform(lang) as any;
    const u = (x: string) => site.url + localizePath(x, lang);
    out.push(`## ${lang === 'en' ? 'English' : '한국어'}`, '');
    out.push(`### ${p.glossary.title} (${u('/glossary')})`, '');
    for (const t of p.glossary.terms) out.push(`- **${t.term}**${t.alt ? ` (${t.alt})` : ''}: ${t.def}`);
    out.push('', `### ${p.nav.themes || 'Themes'}`, '');
    for (const k of THEMES) {
      const th = p.themes[k];
      out.push(`#### ${th.name} — ${u(`/theme/${k}`)}`, th.long || th.desc, ...(th.points || []).map((x: string) => `- ${x}`), ...(th.faq || []).flatMap((f: any) => [`Q: ${f.q}`, `A: ${f.a}`]), '');
    }
    out.push(`### ${p.ux.help.title} (${u('/help')})`, '');
    for (const g of p.ux.help.groups) { out.push(`#### ${g.title}`); for (const x of g.items) out.push(`Q: ${x.q}`, `A: ${x.a}`, ''); }
    const arts = (await allArticles()).filter((a) => a.lang === lang);
    out.push(`### ${lang === 'en' ? 'Journal articles' : '읽을거리'}`, '');
    for (const a of arts) out.push(`- [${a.data.title}](${u(`/journal/${a.slug}`)}): ${a.data.description}`);
    out.push('');
  }
  return new Response(out.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
