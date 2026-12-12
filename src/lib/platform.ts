// 플랫폼(찾기·테마·회원·커뮤니티) 문구와 분류 값
// 문구는 src/i18n/platform/<언어>.json. 한·영·일·중(번체·간체)은 전체, 나머지 언어는 홈·찾기 화면 문구만 있고 빠진 키는 영어로 표시한다.
import { locales, type Locale } from '@/config/site';
import en from '@/i18n/platform/en.json';

const files = import.meta.glob('../i18n/platform/*.json', { eager: true }) as Record<string, { default: any }>;
const byLang: Record<string, any> = {};
for (const [path, mod] of Object.entries(files)) byLang[path.split('/').pop()!.replace('.json', '')] = mod.default;

function deepMerge(base: any, over: any): any {
  if (Array.isArray(base) || Array.isArray(over) || typeof over !== 'object' || over === null) return over ?? base;
  const out: any = { ...base };
  for (const k of Object.keys(over)) out[k] = k in base ? deepMerge(base[k], over[k]) : over[k];
  return out;
}
export type PlatformDict = typeof en;
const cache: Record<string, PlatformDict> = {};
export function getPlatform(lang: Locale): PlatformDict {
  if (!cache[lang]) cache[lang] = lang === 'en' ? en : deepMerge(en, byLang[lang] || {});
  return cache[lang];
}
/** 회원·커뮤니티 화면 문구가 완전히 번역된 언어 */
export const FULL_LANGS: Locale[] = ['ko', 'en', 'ja', 'zh-tw', 'zh-cn'];

export const THEMES = ['rest', 'healing', 'meditation', 'refresh'] as const;
export type ThemeKey = (typeof THEMES)[number];
export const isTheme = (s: string): s is ThemeKey => (THEMES as readonly string[]).includes(s);
export const THEME_ICON: Record<ThemeKey, string> = { rest: '🌙', healing: '🍵', meditation: '🧘', refresh: '🌿' };

export const KINDS = ['rest', 'stay'] as const;
export type KindKey = (typeof KINDS)[number];

/** 시·도 (공간 찾기 지역 필터) */
export const SIDO = [
  { code: 'seoul', ko: '서울', en: 'Seoul' }, { code: 'gyeonggi', ko: '경기', en: 'Gyeonggi' }, { code: 'incheon', ko: '인천', en: 'Incheon' },
  { code: 'gangwon', ko: '강원', en: 'Gangwon' }, { code: 'chungbuk', ko: '충북', en: 'Chungbuk' }, { code: 'chungnam', ko: '충남', en: 'Chungnam' },
  { code: 'daejeon', ko: '대전', en: 'Daejeon' }, { code: 'sejong', ko: '세종', en: 'Sejong' }, { code: 'jeonbuk', ko: '전북', en: 'Jeonbuk' },
  { code: 'jeonnam', ko: '전남', en: 'Jeonnam' }, { code: 'gwangju', ko: '광주', en: 'Gwangju' }, { code: 'gyeongbuk', ko: '경북', en: 'Gyeongbuk' },
  { code: 'gyeongnam', ko: '경남', en: 'Gyeongnam' }, { code: 'daegu', ko: '대구', en: 'Daegu' }, { code: 'ulsan', ko: '울산', en: 'Ulsan' },
  { code: 'busan', ko: '부산', en: 'Busan' }, { code: 'jeju', ko: '제주', en: 'Jeju' },
] as const;
export const sidoName = (code: string, lang: Locale) => { const s = SIDO.find((x) => x.code === code); return s ? (lang === 'ko' ? s.ko : s.en) : ''; };
/** 주소에서 시·도 코드 추정 (호스트가 고르지 않았을 때) */
export function guessSido(address: string) {
  const a = address || '';
  const map: [RegExp, string][] = [[/서울/, 'seoul'], [/경기/, 'gyeonggi'], [/인천/, 'incheon'], [/강원/, 'gangwon'], [/충청북|충북/, 'chungbuk'], [/충청남|충남/, 'chungnam'], [/대전/, 'daejeon'], [/세종/, 'sejong'], [/전북|전라북/, 'jeonbuk'], [/전남|전라남/, 'jeonnam'], [/광주/, 'gwangju'], [/경북|경상북/, 'gyeongbuk'], [/경남|경상남/, 'gyeongnam'], [/대구/, 'daegu'], [/울산/, 'ulsan'], [/부산/, 'busan'], [/제주/, 'jeju']];
  return map.find(([re]) => re.test(a))?.[1] || '';
}

/** [...lang] 경로 매개변수 → 언어. 잘못된 값이면 null (404 처리) */
export function langParam(p: string | undefined): Locale | null {
  if (!p) return 'ko';
  return (locales as string[]).includes(p) && p !== 'ko' ? (p as Locale) : null;
}
