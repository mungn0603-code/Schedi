import { isValid, parseISO } from 'date-fns';
import { logicalDate } from './date';
import type { AppEvent, EventKind } from './types';

const KINDS: EventKind[] = ['app_open', 'app_close', 'sleep'];
const APP = /^[a-z0-9._-]{1,40}$/;
const MAX_SLEEP_MIN = 24 * 60;

// 단축어 URL(?event=app_open&app=instagram&ts=2026-09-29T21:00) → 저장할 기록 (ADR-0025)
// 신뢰 경계: 모르는 event, 형식이 틀린 값은 저장하지 않는다. ts가 없으면 받은 시각
export function parseEvent(q: URLSearchParams, now: number): Omit<AppEvent, 'id'> | null {
  const kind = q.get('event') as EventKind;
  if (!KINDS.includes(kind)) return null;
  let ts = now;
  const rawTs = q.get('ts');
  if (rawTs) {
    const d = parseISO(rawTs); // 시간대가 없으면 기기 로컬 시각
    if (!isValid(d)) return null;
    ts = d.getTime();
  }
  if (kind === 'sleep') {
    const value = Number(q.get('value'));
    return Number.isFinite(value) && value > 0 && value <= MAX_SLEEP_MIN ? { kind, ts, value: Math.round(value) } : null;
  }
  const app = q.get('app')?.trim().toLowerCase();
  return app && APP.test(app) ? { kind, app, ts } : null;
}

// ponytail: 열림→닫힘 한 번이 3시간을 넘으면 닫힘을 놓친 것으로 보고 버린다 [가정]
export const MAX_SESSION_MIN = 180;

const inRange = (ts: number, dayStartsAt: string, start: string, end: string) => {
  const d = logicalDate(ts, dayStartsAt);
  return d >= start && d <= end;
};

// 기간(논리 날짜 [start, end]) 앱별 사용 시간(분). 같은 앱의 열림 → 다음 닫힘이 한 번 (ADR-0025)
export function appMinutes(events: AppEvent[], dayStartsAt: string, start: string, end: string): [app: string, min: number][] {
  const open = new Map<string, number>();
  const total = new Map<string, number>();
  for (const e of [...events].sort((a, b) => a.ts - b.ts)) {
    if (!e.app) continue;
    if (e.kind === 'app_open') open.set(e.app, e.ts);
    else if (e.kind === 'app_close' && open.has(e.app)) {
      const from = open.get(e.app)!;
      open.delete(e.app);
      const min = (e.ts - from) / 60000;
      if (min <= MAX_SESSION_MIN && inRange(from, dayStartsAt, start, end)) total.set(e.app, (total.get(e.app) ?? 0) + min);
    }
  }
  return [...total].map(([a, m]): [string, number] => [a, Math.round(m)]).sort((a, b) => b[1] - a[1]);
}

// 기간 수면 평균(분). 기록한 시각의 논리 날짜 기준, 없으면 null
export function sleepAverage(events: AppEvent[], dayStartsAt: string, start: string, end: string): number | null {
  const xs = events.filter((e) => e.kind === 'sleep' && e.value && inRange(e.ts, dayStartsAt, start, end)).map((e) => e.value!);
  return xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
}
