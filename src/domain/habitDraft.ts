// AI A: 문장으로 루틴 폼 채우기 (ADR-0038). AI 응답은 신뢰하지 않고 여기서 검사한다
export type DraftUnit = 'check' | 'count' | 'minutes';
export interface HabitDraft {
  name: string;
  days: number[]; // 0=일 … 6=토. 7개면 매일
  time?: string; // HH:MM 알림 시각
  unit: DraftUnit;
  value: number;
}

const UNITS: DraftUnit[] = ['check', 'count', 'minutes'];
const MAX_NAME = 30;
const MAX_VALUE = 1000;

// 이름이 없으면 null (호출한 쪽이 오류로 처리). 나머지 잘못된 값은 버리거나 기본값
export function cleanHabitDraft(raw: unknown): HabitDraft | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const name = typeof o.name === 'string' ? o.name.trim().slice(0, MAX_NAME) : '';
  if (!name) return null;
  const days = Array.isArray(o.days)
    ? [...new Set(o.days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))].sort()
    : [];
  const time = typeof o.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(o.time) ? o.time : undefined;
  const unit = UNITS.includes(o.unit as DraftUnit) ? (o.unit as DraftUnit) : 'check';
  const v = o.value;
  const value = unit !== 'check' && Number.isInteger(v) && (v as number) >= 1 && (v as number) <= MAX_VALUE ? (v as number) : 1;
  return { name, days: days.length ? days : [0, 1, 2, 3, 4, 5, 6], ...(time ? { time } : {}), unit, value };
}
