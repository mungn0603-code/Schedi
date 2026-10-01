import { format, isValid, parseISO } from 'date-fns';
import { addDays, dayOfWeek } from './date';

// date = 마감일, start = 시작일(없으면 추가할 때 오늘) (ADR-0015)
// 한 번짜리: date = 마감일, start = 시작일(없으면 추가할 때 오늘) (ADR-0015)
// 반복 (ADR-0033): days = 요일(0=일, 7개면 매일), until = 종료일, time = 시작 시각(알림).
// 한 번 (ADR-0052): time = 약속·마감 시각, meeting = 약속 시작 시각이면 true ("~까지"면 마감)
// routine = 스스로 하려는 습관이면 루틴, 아니면 정해진 주기 일정. 반복의 date는 정렬용(종료일 또는 fallback)
// memo = 요약 한 줄 + 세부 정보 줄 (ADR-0034, ADR-0051, AI만)
export type ParsedTodo = { name: string; date: string; start?: string; days?: number[]; until?: string; time?: string; meeting?: true; routine?: true; memo?: string };

const REL: Record<string, number> = { 오늘: 0, today: 0, 내일: 1, tomorrow: 1, 모레: 2 };
const KO_DAYS = '일월화수목금토';
const EN_DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

// 앞뒤가 공백·문장 경계인 날짜 단어. 뒤에 붙은 '까지'·'에'·'엔'·'에는'은 함께 지운다
const word = (body: string) => new RegExp(`(^|\\s)(?:${body})(?:까지|에는|에|엔)?(?=\\s|$)`, 'i');
const PATTERNS: [RegExp, (m: RegExpMatchArray, today: string) => string | null][] = [
  [word('(오늘|today|내일|tomorrow|모레)'), (m, t) => addDays(t, REL[m[2].toLowerCase()])],
  // ponytail: 주 시작을 월요일(기본 설정)로 가정. 일요일 시작 설정이면 일요일 입력에서 하루 어긋난다
  [word(`다음\\s?주\\s?([${KO_DAYS}])요일`), (m, t) => addDays(t, 7 - ((dayOfWeek(t) + 6) % 7) + ((KO_DAYS.indexOf(m[2]) + 6) % 7))],
  [word(`([${KO_DAYS}])요일`), (m, t) => nextWeekday(t, KO_DAYS.indexOf(m[2]))],
  [word(`(${EN_DAYS.join('|')})`), (m, t) => nextWeekday(t, EN_DAYS.indexOf(m[2].toLowerCase()))],
  [word('(\\d{1,2})월\\s?(\\d{1,2})일'), (m, t) => monthDay(t, m[2], m[3])],
  [word('(\\d{1,2})/(\\d{1,2})'), (m, t) => monthDay(t, m[2], m[3])],
];

const DAILY = word('(매일|날마다|every\\s?day|daily)');
// "매주 화목" "매주 토요일마다" (요일 사이 쉼표는 문장 나누기 전에 붙여 둔다)
const WEEKLY = new RegExp(`(^|\\s)매주\\s?([${KO_DAYS}]+)(?:요일)?(?:마다)?(?=\\s|$)`);
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
// 시각 (ADR-0048): "저녁 6시", "오전 9시 30분", "밤 11시 반". 오후·저녁·밤은 12를 더하고 밤 12시는 00:00
// ponytail: 앞말 없는 "6시"는 그대로 06:00. 오후로 짐작하지 않는다
const CLOCK = word('(?:(오전|오후|새벽|저녁|밤)\\s?)?(\\d{1,2})시(?:\\s?(반|\\d{1,2}분))?');
function clock(m: RegExpMatchArray) {
  let h = Number(m[3]);
  const min = m[4] === '반' ? 30 : m[4] ? parseInt(m[4]) : 0;
  if (h > 24 || min > 59) return null;
  if (/오후|저녁|밤/.test(m[2] ?? '') && h < 12) h += 12;
  else if (m[2] === '밤' && h === 12) h = 0;
  return `${String(h % 24).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

// 오늘 포함 다가오는 요일
const nextWeekday = (today: string, dow: number) => addDays(today, (dow - dayOfWeek(today) + 7) % 7);

// ponytail: 연도 없는 날짜는 올해로 해석 (ADR-0013). 연말에 1/5를 쓰면 지난 할 일로 들어간다
function monthDay(today: string, m: string, d: string) {
  const date = new Date(Number(today.slice(0, 4)), Number(m) - 1, Number(d));
  return isValid(date) && date.getMonth() === Number(m) - 1 ? format(date, 'yyyy-MM-dd') : null;
}

// 한글 음절 = 0xAC00 + (초성×21 + 중성)×28 + 종성
const HANGUL = 0xac00;
const isHangul = (c: string) => c >= '가' && c <= '힣';
const jung = (c: string) => Math.floor(((c.charCodeAt(0) - HANGUL) % 588) / 28);
const withJung = (c: string, j: number) => String.fromCharCode(c.charCodeAt(0) + (j - jung(c)) * 28);
const JONG_RIEUL = 8;
// 줄어든 어간 음절을 기본형으로: 봐→보, 줘→주, 셔→시, 돼→되, 해→하. 중성 번호 ㅘ9→ㅗ8, ㅝ14→ㅜ13, ㅕ6→ㅣ20, ㅙ10→ㅚ11
const UNCONTRACT: Record<number, number> = { 9: 8, 14: 13, 6: 20, 10: 11 };
// ㅓ는 기본형(서다·건너다)과 줄어든 꼴(쓰다→써)이 같아 흔한 것만 따로
const SPECIAL: Record<string, string> = { 해: '하', 써: '쓰', 꺼: '끄', 떠: '뜨' };
function stemSyllable(c: string) {
  if (SPECIAL[c]) return SPECIAL[c];
  const j = UNCONTRACT[jung(c)];
  return j === undefined ? c : withJung(c, j);
}

// 규칙 정리 이름의 말끝을 명사형으로 (ADR-0021): "은행 가야 해" → "은행 가기", "보고서 쓸 거야" → "보고서 쓰기"
// ponytail: 흔한 어미만 다룬다. 르 불규칙(불러야→부르기)·ㅂ 불규칙(도와야→돕기)은 틀린 형태가 나올 수 있다
export function tidyName(name: string): string {
  const will = name.match(/^(.*[가-힣]) (?:거야|거임|거다|것|예정)$/);
  if (will) {
    if (will[1].endsWith('을')) return will[1].slice(0, -1) + '기'; // 먹을 → 먹기
    const last = will[1].charCodeAt(will[1].length - 1);
    return (last - HANGUL) % 28 === JONG_RIEUL ? will[1].slice(0, -1) + String.fromCharCode(last - JONG_RIEUL) + '기' : name;
  }
  const must = name.match(/^(.*?)(아|어|여)?야(?: ?(?:해|함|한다|합니다|해요|돼|됨|된다|돼요|됩니다|하는데|겠다|겠어|지))?$/);
  if (must && must[1] && isHangul(must[1].at(-1)!)) {
    const stem = must[1];
    return (must[2] ? stem : stem.slice(0, -1) + stemSyllable(stem.at(-1)!)) + '기';
  }
  return name.replace(/기로 ?(?:했어|했음|했다|함|해)$/, '기');
}

// 붙여넣은 여러 줄을 할 일 목록으로 정리 (SPEC 5.1). 날짜 단어가 없으면 fallback 날짜
export function parseTodos(text: string, today: string, fallback: string): ParsedTodo[] {
  const seen = new Set<string>();
  const out: ParsedTodo[] = [];
  // 줄·쉼표·세미콜론, 문장 끝 마침표(번호 '1.'은 제외), '그리고'·'하고'로 나눈다 (ADR-0020)
  const joined = text.replace(/매주\s?[일월화수목금토](?:\s?[,·/]?\s?[일월화수목금토])+/g, (m) => m.replace(/[\s,·/]/g, '').replace('매주', '매주 '));
  for (const raw of joined.split(/[\n,;]+|(?<!\d)\.(?=\s|$)|\s(?:그리고|하고)\s/)) {
    let name = raw.replace(/^\s*(?:[-*•·□☐▪◦]|\d+[.)]|\[[ xX]?\])\s*/, '').trim();
    let date = fallback;
    let found = false;
    // 매일 = 루틴, 매주 요일 = 주기 일정 [가정: 규칙 정리의 구분]
    let days: number[] | undefined;
    let routine = false;
    if (DAILY.test(name)) {
      days = ALL_DAYS;
      routine = true;
      name = name.replace(DAILY, '$1');
    } else {
      const w = name.match(WEEKLY);
      if (w) {
        days = [...new Set([...w[2]].map((c) => KO_DAYS.indexOf(c)))].sort();
        name = name.replace(WEEKLY, '$1');
      }
    }
    for (const [re, fn] of PATTERNS) {
      const m = name.match(re);
      const d = m && fn(m, today);
      if (!d) continue;
      date = d;
      found = true;
      name = name.replace(re, '$1');
      break;
    }
    const c = name.match(CLOCK);
    const time = c && clock(c);
    if (time) name = name.replace(CLOCK, '$1');
    name = tidyName(name.replace(/\s+/g, ' ').trim());
    const key = `${days ? days.join('') : date}|${name.toLowerCase()}`;
    if (!name || seen.has(key)) continue;
    seen.add(key);
    // 반복에 붙은 날짜는 종료일 ("11/26까지 매주 화")
    const at = time ? { time } : {};
    const meeting = time && !days && !/까지/.test(c![0]) ? { meeting: true as const } : {};
    out.push(days ? { name, date, days, ...(found ? { until: date } : {}), ...at, ...(routine ? { routine: true as const } : {}) } : { name, date, ...at, ...meeting });
  }
  // 날짜순, 같은 날짜는 입력 순서 (sort는 안정 정렬)
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_TODOS = 50;
// 2026-02-31 같은 넘치는 날짜 거부
const realDate = (d: string) => isValid(parseISO(d)) && format(parseISO(d), 'yyyy-MM-dd') === d;
const MAX_NAME = 80;
const MAX_MEMO = 600;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const str = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
// "요약: …" 한 줄 + "· …" 세부 줄 (ADR-0051)
function memoOf(x: { summary?: unknown; details?: unknown }, label: string): { memo?: string } {
  const summary = str(x?.summary);
  const details = Array.isArray(x?.details) ? x.details.map((d) => str(d).replace(/^[·•\-*]\s*/, '')).filter(Boolean) : [];
  const text = [summary && (label ? `${label}: ${summary}` : summary), ...details.map((d) => `· ${d}`)].filter(Boolean).join('\n');
  return text ? { memo: text.slice(0, MAX_MEMO) } : {};
}

// 신뢰 경계: AI 응답을 검사해 형식이 맞는 항목만 남긴다. 날짜가 없거나 잘못되면 fallback (ADR-0014)
export function cleanTodos(raw: unknown, fallback: string, summaryLabel = ''): ParsedTodo[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: ParsedTodo[] = [];
  for (const x of raw.slice(0, MAX_TODOS)) {
    const name = typeof x?.name === 'string' ? x.name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME) : '';
    const ok = (v: unknown): v is string => typeof v === 'string' && ISO.test(v) && realDate(v);
    const d = ok(x?.date) ? x.date : fallback;
    const days = Array.isArray(x?.days)
      ? [...new Set((x.days as unknown[]).filter((n): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 6))].sort()
      : [];
    const key = `${days.length ? days.join('') : d}|${name.toLowerCase()}`;
    if (!name || seen.has(key)) continue;
    seen.add(key);
    const memo = memoOf(x, summaryLabel);
    const time = typeof x?.time === 'string' && TIME.test(x.time) ? x.time : undefined;
    if (!days.length) {
      out.push({
        name,
        date: d,
        ...(ok(x?.start) && x.start < d ? { start: x.start } : {}),
        ...(time ? { time } : {}),
        ...(time && x?.meeting === true ? { meeting: true as const } : {}),
        ...memo,
      });
      continue;
    }
    const start = ok(x?.start) ? x.start : undefined;
    const until = ok(x?.until) && (!start || x.until >= start) ? x.until : undefined;
    out.push({
      name,
      date: until ?? fallback,
      days,
      ...(start ? { start } : {}),
      ...(until ? { until } : {}),
      ...(time ? { time } : {}),
      ...(x?.routine === true ? { routine: true as const } : {}),
      ...memo,
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
