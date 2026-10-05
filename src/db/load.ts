// DB 전체를 화면·에이전트가 쓰는 모양으로 불러온다. 앱의 store와 MCP 서버(ADR-0067)가 함께 쓴다
import { logicalDate } from '../domain/date';
import type { AppEvent, Ctx, DayMark, Group, HabitData, Log, RepeatPlan, Settings, TimerState, Vacation } from '../domain/types';
import { db, DEFAULT_SETTINGS } from './db';

export interface Data {
  habits: import('../domain/types').Habit[];
  plans: RepeatPlan[];
  logs: Log[];
  dayMarks: DayMark[];
  groups: Group[];
  vacations: Vacation[];
  timers: TimerState[];
  events: AppEvent[];
  settings: Settings;
}

export async function loadData(): Promise<Data> {
  const [habits, plans, logs, dayMarks, groups, vacations, timers, events, s] = await Promise.all([
    db.habits.orderBy('order').toArray(),
    db.plans.toArray(),
    db.logs.orderBy('timestamp').toArray(),
    db.dayMarks.toArray(),
    db.groups.orderBy('order').toArray(),
    db.vacations.toArray(),
    db.timers.toArray(),
    db.events.orderBy('ts').toArray(),
    db.settings.get('app'),
  ]);
  return { habits, plans, logs, dayMarks, groups, vacations, timers, events, settings: { ...DEFAULT_SETTINGS, ...s } };
}

export function indexData(d: Pick<Data, 'habits' | 'plans' | 'logs' | 'dayMarks'>) {
  const byId = new Map<string, HabitData>();
  for (const habit of d.habits) byId.set(habit.id, { habit, plans: [], logs: [], marks: [] });
  for (const p of d.plans) byId.get(p.habitId)?.plans.push(p);
  for (const l of d.logs) byId.get(l.habitId)?.logs.push(l);
  for (const m of d.dayMarks) byId.get(m.habitId)?.marks.push(m);
  return byId;
}

export const makeCtx = (s: Settings, now: number): Ctx => ({
  dayStartsAt: s.dayStartsAt,
  weekStartsOn: s.weekStartsOn,
  today: logicalDate(now, s.dayStartsAt),
});
