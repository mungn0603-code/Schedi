import type { TFunction } from 'i18next';
import { daysUntil } from '../domain/date';
import type { Goal, Habit, RepeatRule } from '../domain/types';

export const fmtNum = (n: number) => String(Math.round(n * 10) / 10);

export function unitLabel(t: TFunction, goal: Goal) {
  if (goal.unit === 'custom') return goal.customUnitLabel ?? '';
  return t(`unitShort.${goal.unit}`);
}

export function ruleText(t: TFunction, rule: RepeatRule) {
  if (rule.kind === 'daily') return t('rule.daily');
  if (rule.kind === 'weekdays')
    return [...rule.days].sort().map((d) => t(`dow.${d}`)).join('·');
  return t('rule.monthDaysText', { days: [...rule.days].sort((a, b) => a - b).join(', ') });
}

// 예: "매일, 20분/45분"
export function goalText(t: TFunction, goal: Goal, sum: number) {
  const interval = goal.interval === 'day' ? '' : ` ${t(`intervalThis.${goal.interval}`)}`;
  if (goal.unit === 'check' && goal.value === 1 && goal.interval === 'day') return '';
  const u = unitLabel(t, goal);
  return `${fmtNum(sum)}${u}/${fmtNum(goal.value)}${u}${interval}`;
}

export const fmtDuration = (ms: number) => {
  const s = Math.floor(ms / 1000);
  const hh = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return hh ? `${hh}:${mm}:${ss}` : `${mm}:${ss}`;
};

// 할 일의 약속·마감 시각 (ADR-0052): "14:00 미팅" / "23:00 마감". 시각이 없으면 빈 문자열
export const dueText = (t: TFunction, h: Habit) => (h.dueTime ? `${h.dueTime} ${t(h.meeting ? 'editor.meeting' : 'editor.dueKind')}` : '');

// 2026-09-29 → 09/29
export const md = (d: string) => d.slice(5).replace('-', '/');

// 마감까지: D-3 / 오늘 마감 / 2일 지남
export function ddayText(t: TFunction, today: string, end: string) {
  const n = daysUntil(today, end);
  return n > 0 ? t('todo.dday', { n }) : n === 0 ? t('todo.dueToday') : t('todo.overdueDays', { n: -n });
}
