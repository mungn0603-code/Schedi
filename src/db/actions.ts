import { planAt } from '../domain/status';
import { msToUnit, elapsedMs } from '../domain/timer';
import type { AppEvent, DayMark, Goal, Group, Habit, Log, RepeatRule, TimerState, Vacation } from '../domain/types';
import { db, uid } from './db';

export const addLog = (habitId: string, timestamp: number, value: number, note?: string) =>
  db.logs.add({ id: uid(), habitId, timestamp, value, ...(note ? { note } : {}) });

export const updateLog = (log: Log) => db.logs.put(log);
export const deleteLog = (id: string) => db.logs.delete(id);
export const deleteLogs = (ids: string[]) => db.logs.bulkDelete(ids);

export async function setMark(habitId: string, date: string, mark: DayMark['mark'] | null) {
  if (mark) await db.dayMarks.put({ habitId, date, mark });
  else await db.dayMarks.delete([habitId, date]);
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// SPEC 5.2: 반복·목표가 바뀌면 today부터 유효한 새 RepeatPlan. 과거 기간은 이전 계획으로 판정
export async function saveHabit(habit: Habit, rule: RepeatRule, goal: Goal, today: string) {
  await db.transaction('rw', db.habits, db.plans, async () => {
    await db.habits.put(habit);
    const plans = await db.plans.where('habitId').equals(habit.id).toArray();
    let from = habit.startsOn;
    if (plans.length) {
      if (today > from) from = today;
      const cur = planAt(plans, from);
      if (same(cur.rule, rule) && same(cur.goal, goal)) return;
      // 시작 전 습관이거나 같은 날 재수정이면 덮어씀
      await db.plans.bulkDelete(plans.filter((p) => p.effectiveFrom >= from).map((p) => p.id));
    }
    await db.plans.add({ id: uid(), habitId: habit.id, effectiveFrom: from, rule, goal });
  });
}

export async function duplicateHabit(id: string, suffix: string) {
  const h = await db.habits.get(id);
  if (!h) return;
  const copy = { ...h, id: uid(), name: `${h.name} ${suffix}`, order: h.order + 0.5, createdAt: Date.now() };
  const plans = await db.plans.where('habitId').equals(id).toArray();
  await db.transaction('rw', db.habits, db.plans, async () => {
    await db.habits.add(copy);
    await db.plans.bulkAdd(plans.map((p) => ({ ...p, id: uid(), habitId: copy.id })));
  });
  await renumber();
}

export async function deleteHabit(id: string) {
  await db.transaction('rw', [db.habits, db.plans, db.logs, db.dayMarks, db.achievements, db.timers], async () => {
    await db.habits.delete(id);
    for (const t of [db.plans, db.logs, db.dayMarks, db.achievements]) await t.where('habitId').equals(id).delete();
    await db.timers.delete(id);
  });
}

// 기록 초기화: 기록·표시·성취·타이머를 지우고 습관 설정은 남긴다
export async function resetHabitHistory(id: string) {
  await db.transaction('rw', [db.logs, db.dayMarks, db.achievements, db.timers], async () => {
    for (const t of [db.logs, db.dayMarks, db.achievements]) await t.where('habitId').equals(id).delete();
    await db.timers.delete(id);
  });
}

export const addEvent = (e: Omit<AppEvent, 'id'>) => db.events.add({ id: uid(), ...e });

// 계획은 두고 습관 필드만 바꿀 때 (ADR-0022)
export const putHabit = (h: Habit) => db.habits.put(h);

export const setArchived = (id: string, archived: boolean) => db.habits.update(id, { archived });

async function renumber() {
  const hs = await db.habits.orderBy('order').toArray();
  await db.habits.bulkPut(hs.map((h, i) => ({ ...h, order: i })));
}

export const reorder = <T extends { id: string; order: number }>(table: 'habits' | 'groups', items: T[]) =>
  db.table(table).bulkPut(items.map((x, i) => ({ ...x, order: i })));

export const saveGroup = (g: Group) => db.groups.put(g);
export async function deleteGroup(id: string) {
  await db.transaction('rw', db.groups, db.habits, async () => {
    await db.groups.delete(id);
    const hs = await db.habits.toArray();
    await db.habits.bulkPut(
      hs
        .filter((h) => h.mainGroupId === id || h.secondaryGroupIds.includes(id))
        .map((h) => ({
          ...h,
          mainGroupId: h.mainGroupId === id ? undefined : h.mainGroupId,
          secondaryGroupIds: h.secondaryGroupIds.filter((x) => x !== id),
        })),
    );
  });
}

export const saveVacation = (v: Vacation) => db.vacations.put(v);
export const deleteVacation = (id: string) => db.vacations.delete(id);

// 타이머 (SPEC 4.9)
export async function startTimer(habitId: string, now: number) {
  const t = await db.timers.get(habitId);
  await db.timers.put(
    t ? { ...t, startedAt: t.startedAt ?? now } : { habitId, startedAt: now, accumulatedMs: 0, lastAlertAt: 0 },
  );
}

export async function pauseTimer(t: TimerState, now: number) {
  await db.timers.put({ ...t, startedAt: null, accumulatedMs: elapsedMs(t, now) });
}

export async function stopTimer(t: TimerState, now: number, goal: Goal, value?: number) {
  const v = value ?? msToUnit(elapsedMs(t, now), goal.unit);
  await db.transaction('rw', db.timers, db.logs, async () => {
    await db.timers.delete(t.habitId);
    if (v > 0) await addLog(t.habitId, now, v);
  });
}

export const markAlerted = (t: TimerState, now: number) => db.timers.put({ ...t, lastAlertAt: elapsedMs(t, now) });

// 할 일 여러 개를 한 번에 추가. date = 마감일, 시작일 기본은 오늘 (마감일이 과거면 마감일) (ADR-0015)
export async function addTodos(list: { name: string; date: string; start?: string }[], order: number, now: number, today: string) {
  for (const [i, { name, date, start }] of list.entries())
    await saveHabit(
      {
        id: uid(),
        name,
        icon: '📝',
        color: 'blue',
        type: 'todo',
        startsOn: start ?? (date < today ? date : today),
        endsOn: date,
        secondaryGroupIds: [],
        streakEnabled: false,
        excludeFromDailyProgress: false,
        reminder: { enabled: false, mode: 'auto', times: [] },
        order: order + i,
        archived: false,
        createdAt: now,
      },
      { kind: 'daily' },
      { value: 1, unit: 'check', interval: 'day' },
      today,
    );
}
