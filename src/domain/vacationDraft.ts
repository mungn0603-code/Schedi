import { isValid, parseISO } from 'date-fns';
import { daysUntil } from './date';

// 문장으로 휴가 기간 채우기 (ADR-0042). AI 응답은 신뢰하지 않고 여기서 검사한다
export interface VacationDraft {
  start: string;
  end: string;
}

const MAX_DAYS = 366;
const isDate = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && isValid(parseISO(x)) && parseISO(x).getDate() === Number(x.slice(8));

// 날짜가 아니거나 끝이 시작보다 앞이거나 1년을 넘으면 null (호출한 쪽이 오류로 처리)
export function cleanVacation(raw: unknown): VacationDraft | null {
  if (!raw || typeof raw !== 'object') return null;
  const { start, end } = raw as Record<string, unknown>;
  if (!isDate(start) || !isDate(end)) return null;
  const n = daysUntil(start, end);
  return n >= 0 && n < MAX_DAYS ? { start, end } : null;
}
