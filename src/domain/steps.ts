import { addDays } from './date';

// 메모 안의 단계 (ADR-0057). "· "로 시작하는 줄은 할 단계, "✓ "는 끝낸 단계. 따로 저장하지 않고 메모 글자 그대로 둔다
const OPEN = '· ';
const DONE = '✓ ';
export const MAX_MEMO = 1000;
const MAX_STEPS = 6;
const MAX_STEP = 40;

export interface MemoLine {
  text: string; // 앞 표시를 뺀 내용
  step: boolean;
  done: boolean;
}

export const memoLines = (memo: string): MemoLine[] =>
  memo.split('\n').map((l) =>
    l.startsWith(OPEN) ? { text: l.slice(OPEN.length), step: true, done: false }
    : l.startsWith(DONE) ? { text: l.slice(DONE.length), step: true, done: true }
    : { text: l, step: false, done: false },
  );

// i번째 줄이 단계면 끝냄 ↔ 안 끝냄
export const toggleStep = (memo: string, i: number) =>
  memo.split('\n').map((l, j) => (j !== i ? l : l.startsWith(OPEN) ? DONE + l.slice(OPEN.length) : l.startsWith(DONE) ? OPEN + l.slice(DONE.length) : l)).join('\n');

export function stepCount(memo: string | undefined) {
  const steps = memoLines(memo ?? '').filter((l) => l.step);
  return { done: steps.filter((l) => l.done).length, total: steps.length };
}

// AI가 나눈 단계 검사. 문자열만, 앞 글머리표는 떼고, 중복·이미 있는 단계는 버린다. 하나도 안 남으면 null
export function cleanSteps(raw: unknown, memo = ''): string[] | null {
  if (!Array.isArray(raw)) return null;
  const seen = new Set(memoLines(memo).filter((l) => l.step).map((l) => l.text));
  const out: string[] = [];
  for (const x of raw) {
    if (typeof x !== 'string') continue;
    const s = x.replace(/\s+/g, ' ').replace(/^(?:[·✓•\-*]|\d+[.)])\s*/, '').trim().slice(0, MAX_STEP);
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
    if (out.length === MAX_STEPS) break;
  }
  return out.length ? out : null;
}

// 메모 끝에 단계 줄을 붙인다. 메모 길이 한도를 넘는 줄은 버린다
export function appendSteps(memo: string, steps: string[]) {
  let out = memo.trimEnd();
  for (const s of steps) {
    const next = out ? `${out}\n${OPEN}${s}` : OPEN + s;
    if (next.length > MAX_MEMO) break;
    out = next;
  }
  return out;
}

// 미루기 (ADR-0058): 오늘·내일·다음 주 중 지금 마감일보다 뒤인 날만
export const postponeOptions = (endsOn: string, today: string) =>
  (['today', 'tomorrow', 'nextWeek'] as const)
    .map((key, i) => ({ key, date: addDays(today, [0, 1, 7][i]) }))
    .filter((o) => o.date > endsOn);
