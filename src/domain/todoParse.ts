import { format, isValid } from 'date-fns';
import { addDays, dayOfWeek } from './date';

export type ParsedTodo = { name: string; date: string };

const REL: Record<string, number> = { 오늘: 0, today: 0, 내일: 1, tomorrow: 1, 모레: 2 };
const KO_DAYS = '일월화수목금토';
const EN_DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

// 앞뒤가 공백·문장 경계인 날짜 단어. 뒤에 붙은 '까지'·'에'는 함께 지운다
const word = (body: string) => new RegExp(`(^|\\s)(?:${body})(?:까지|에)?(?=\\s|$)`, 'i');
const PATTERNS: [RegExp, (m: RegExpMatchArray, today: string) => string | null][] = [
  [word('(오늘|today|내일|tomorrow|모레)'), (m, t) => addDays(t, REL[m[2].toLowerCase()])],
  [word(`([${KO_DAYS}])요일`), (m, t) => nextWeekday(t, KO_DAYS.indexOf(m[2]))],
  [word(`(${EN_DAYS.join('|')})`), (m, t) => nextWeekday(t, EN_DAYS.indexOf(m[2].toLowerCase()))],
  [word('(\\d{1,2})월\\s?(\\d{1,2})일'), (m, t) => monthDay(t, m[2], m[3])],
  [word('(\\d{1,2})/(\\d{1,2})'), (m, t) => monthDay(t, m[2], m[3])],
];

// 오늘 포함 다가오는 요일
const nextWeekday = (today: string, dow: number) => addDays(today, (dow - dayOfWeek(today) + 7) % 7);

// ponytail: 연도 없는 날짜는 올해로 해석 (ADR-0013). 연말에 1/5를 쓰면 지난 할 일로 들어간다
function monthDay(today: string, m: string, d: string) {
  const date = new Date(Number(today.slice(0, 4)), Number(m) - 1, Number(d));
  return isValid(date) && date.getMonth() === Number(m) - 1 ? format(date, 'yyyy-MM-dd') : null;
}

// 붙여넣은 여러 줄을 할 일 목록으로 정리 (SPEC 5.1). 날짜 단어가 없으면 fallback 날짜
export function parseTodos(text: string, today: string, fallback: string): ParsedTodo[] {
  const seen = new Set<string>();
  const out: ParsedTodo[] = [];
  for (const raw of text.split(/[\n,;]+/)) {
    let name = raw.replace(/^\s*(?:[-*•·□☐▪◦]|\d+[.)]|\[[ xX]?\])\s*/, '').trim();
    let date = fallback;
    for (const [re, fn] of PATTERNS) {
      const m = name.match(re);
      const d = m && fn(m, today);
      if (!d) continue;
      date = d;
      name = name.replace(re, '$1');
      break;
    }
    name = name.replace(/\s+/g, ' ').trim();
    const key = `${date}|${name.toLowerCase()}`;
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push({ name, date });
  }
  // 날짜순, 같은 날짜는 입력 순서 (sort는 안정 정렬)
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
