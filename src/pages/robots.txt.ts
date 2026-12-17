import type { APIRoute } from 'astro';
import { site } from '@/config/site';

export const prerender = true;

// 검색엔진·AI 검색 모두 공개 페이지는 허용. 관리·개인 조회 화면만 막는다.
// /host, /me 는 앞부분만 맞아도 막히므로($ 와 / 로 끊음) 공개 페이지 /hosts, /media 까지 막지 않게 한다.
export const GET: APIRoute = () =>
  new Response(
    [
      'User-agent: *',
      'Allow: /',
      'Disallow: /admin',
      'Disallow: /host$',
      'Disallow: /host/',
      'Disallow: /api',
      'Disallow: /my',
      'Disallow: /*/my',
      'Disallow: /book/done',
      'Disallow: /*/book/done',
      'Disallow: /cdn-cgi/',
      'Disallow: /me$',
      'Disallow: /me/',
      'Disallow: /*/me$',
      'Disallow: /*/me/',
      'Disallow: /login',
      'Disallow: /*/login',
      'Disallow: /signup',
      'Disallow: /*/signup',
      'Disallow: /password',
      'Disallow: /*/password',
      'Disallow: /auth/',
      'Disallow: /logout',
      'Disallow: /*/write',
      '',
      // AI 검색·답변 엔진(GEO/AEO): 공개 페이지를 읽고 인용할 수 있게 명시적으로 허용한다. 핵심 사실은 /llms.txt 에 정리
      ...['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'Claude-User', 'PerplexityBot', 'Perplexity-User', 'Google-Extended', 'Applebot-Extended', 'Bingbot', 'Yeti', 'Daumoa'].flatMap((ua) => [`User-agent: ${ua}`, 'Allow: /', 'Disallow: /admin', 'Disallow: /host$', 'Disallow: /host/', 'Disallow: /api', 'Disallow: /me$', 'Disallow: /me/', 'Disallow: /auth/', '']),
      `Sitemap: ${site.url}/sitemap.xml`,
      '',
      // Daum 웹마스터도구 소유 확인 줄 (site.ts의 verification.daum)
      ...(site.verification.daum ? [site.verification.daum, ''] : []),
    ].join('\n'),
    { headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
  );
