import { format, parseISO } from 'date-fns';
import { addDays, toMinutes } from './date';
import { isDue, periodAt } from './status';
import type { Ctx, Group, Habit, HabitData, Vacation } from './types';

export const HORIZON_DAYS = 14;

export interface ReminderRow {
  habit_id: string;
  fire_at: string; // ISO
  title: string;
  body: string;
}

// auto 모드: 가장 최근 기록 시각 (SPEC 4.11)
export function autoTime(hd: HabitData): string | null {
  const last = hd.logs.reduce<number | null>((a, l) => (l.value > 0 && (a === null || l.timestamp > a) ? l.timestamp : a), null);
  return last === null ? null : format(last, 'HH:mm');
}

// 논리 날짜 d의 HH:mm 알림 시각. dayStartsAt 이전 시각은 다음 달력 날짜 (SPEC 4.1)
export function fireTime(d: string, hhmm: string, dayStartsAt: string): number {
  const at = parseISO(d);
  let m = toMinutes(hhmm);
  if (m < toMinutes(dayStartsAt)) m += 24 * 60;
  at.setMinutes(m);
  return at.getTime();
}

// 할 일 알림 시각: 미팅은 시작 1시간 전, 마감은 2시간 전. 시각이 없으면 마감일 자정 마감 (ADR-0052)
export function dueFireTime(habit: Habit, dayStartsAt: string): number | null {
  if (habit.type !== 'todo' || !habit.endsOn) return null;
  const due = habit.dueTime ? fireTime(habit.endsOn, habit.dueTime, dayStartsAt) : parseISO(addDays(habit.endsOn, 1)).getTime();
  return due - (habit.meeting && habit.dueTime ? 1 : 2) * 3600_000;
}

// 앞으로 HORIZON_DAYS일의 알림 목록. 서버는 이 목록을 그대로 발송만 한다 (ADR-0012)
export function computeReminders(
  list: HabitData[],
  groups: Group[],
  vacations: Vacation[],
  ctx: Ctx,
  now: number,
  body: string,
  dueBody?: (habit: Habit) => string,
): ReminderRow[] {
  const muted = new Set(groups.filter((g) => !g.notificationsEnabled).map((g) => g.id));
  const out: ReminderRow[] = [];
  for (const hd of list) {
    const { habit } = hd;
    const due = dueBody && dueFireTime(habit, ctx.dayStartsAt);
    // 할 일 알림은 리마인더 설정과 무관하게 보낸다. 완료했으면 생략
    if (due && due > now && habit.endsOn! <= addDays(ctx.today, HORIZON_DAYS) && periodAt(hd, vacations, ctx, habit.endsOn!)?.status === 'pending') {
      out.push({ habit_id: habit.id, fire_at: new Date(due).toISOString(), title: `${habit.icon} ${habit.name}`.slice(0, 120), body: dueBody(habit) });
    }
    if (!habit.reminder.enabled || habit.type === 'bad') continue;
    if ([habit.mainGroupId, ...habit.secondaryGroupIds].some((g) => g && muted.has(g))) continue;
    const times = habit.reminder.mode === 'auto' ? [autoTime(hd)].filter((x): x is string => !!x) : habit.reminder.times;
    for (let i = 0; i <= HORIZON_DAYS; i++) {
      const d = addDays(ctx.today, i);
      if (!isDue(hd, d)) continue;
      // 이미 완료·건너뜀·실패한 기간은 생략 (휴가는 skipped로 판정됨)
      if (periodAt(hd, vacations, ctx, d)?.status !== 'pending') continue;
      for (const t of times) {
        const at = fireTime(d, t, ctx.dayStartsAt);
        if (at <= now) continue;
        out.push({ habit_id: habit.id, fire_at: new Date(at).toISOString(), title: `${habit.icon} ${habit.name}`.slice(0, 120), body });
      }
    }
  }
  return out.sort((a, b) => a.fire_at.localeCompare(b.fire_at)).slice(0, 1000);
}
