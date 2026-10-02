import { planAt } from '../domain/status';
import { msToUnit, elapsedMs } from '../domain/timer';
import type { ChatMsg, EditPatch } from '../domain/agent';
import type { GroupDraft } from '../domain/groupPlan';
import type { Change } from '../domain/recap';
import type { AppEvent, DayMark, Goal, Group, Habit, HabitData, Log, RepeatRule, TimerState } from '../domain/types';
import type { ParsedTodo } from '../domain/todoParse';
import { db, TABLES, uid } from './db';

export const addLog = (habitId: string, timestamp: number, value: number, note?: string) =>
  db.logs.add({ id: uid(), habitId, timestamp, value, ...(note ? { note } : {}) });

export const updateLog = (log: Log) => db.logs.put(log);
export const deleteLog = (id: string) => db.logs.delete(id);
export const deleteLogs = (ids: string[]) => db.logs.bulkDelete(ids);

export async function setMark(habitId: string, date: string, mark: DayMark['mark'] | null, note?: string) {
  if (mark) await db.dayMarks.put({ habitId, date, mark, ...(note ? { note } : {}) });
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
  await db.transaction('rw', [db.habits, db.plans, db.logs, db.dayMarks, db.timers], async () => {
    await db.habits.delete(id);
    for (const t of [db.plans, db.logs, db.dayMarks]) await t.where('habitId').equals(id).delete();
    await db.timers.delete(id);
  });
}

// 기록 초기화: 기록·표시·타이머를 지우고 습관 설정은 남긴다
export async function resetHabitHistory(id: string) {
  await db.transaction('rw', [db.logs, db.dayMarks, db.timers], async () => {
    for (const t of [db.logs, db.dayMarks]) await t.where('habitId').equals(id).delete();
    await db.timers.delete(id);
  });
}

export const addEvent = (e: Omit<AppEvent, 'id'>) => db.events.add({ id: uid(), ...e });

// 리캡 제안 적용 (ADR-0039): 요일·목표는 오늘부터 새 계획(과거 판정 불변), 시각은 알림 시각
export async function applyChange(hd: HabitData, change: Change, today: string) {
  if (change.due) return postponeTodo(hd.habit.id, change.due); // 놓친 할 일 미루기 (ADR-0059)
  const plan = planAt(hd.plans, today);
  const rule: RepeatRule = change.days ? (change.days.length === 7 ? { kind: 'daily' } : { kind: 'weekdays', days: change.days }) : plan.rule;
  const goal = change.goal ? { ...plan.goal, value: change.goal } : plan.goal;
  const habit = change.time ? { ...hd.habit, reminder: { enabled: true, mode: 'custom' as const, times: [change.time] } } : hd.habit;
  await saveHabit(habit, rule, goal, today);
}

// 한 일 분류 결과 저장 (ADR-0028)
export const setCategories = (xs: { id: string; category: string }[]) =>
  db.transaction('rw', db.habits, () => Promise.all(xs.map(({ id, category }) => db.habits.update(id, { category }))));

// 일정 메모 (ADR-0034). 빈 문자열이면 지운다
export const setMemo = (id: string, memo: string) => db.habits.update(id, { memo: memo.trim() || undefined });

// 일정 미루기 (ADR-0058): 마감일만 뒤로 옮긴다
export const postponeTodo = (id: string, endsOn: string) => db.habits.update(id, { endsOn });

// 에이전트의 할 일 편집 (ADR-0063). time null = 시각 빼기(미팅 표시도 함께)
export const editTodo = (id: string, p: EditPatch) =>
  db.habits.update(id, {
    ...(p.name ? { name: p.name } : {}),
    ...(p.date ? { endsOn: p.date } : {}),
    ...(p.start ? { startsOn: p.start } : {}),
    ...(p.time === null ? { dueTime: undefined, meeting: undefined } : p.time ? { dueTime: p.time } : {}),
    ...(p.meeting !== undefined && p.time !== null ? { meeting: p.meeting ? (true as const) : undefined } : {}),
  });

export const addVacation = (start: string, end: string) => db.vacations.add({ id: uid(), start, end, habitIds: 'all' });
export const deleteVacation = (id: string) => db.vacations.delete(id);

// 전체 초기화 (ADR-0036): 모든 데이터를 지우고 기기에만 있는 API 키만 남긴다
export async function resetAll() {
  await db.transaction('rw', [...TABLES, 'timers', 'chats'], async () => {
    const key = (await db.settings.get('app'))?.geminiApiKey;
    for (const t of [...TABLES, 'timers', 'chats']) await db.table(t).clear();
    if (key) await db.settings.put({ id: 'app', geminiApiKey: key } as never);
  });
}

export const setArchived = (id: string, archived: boolean) => db.habits.update(id, { archived });

// 그룹 (ADR-0037). 삭제하면 소속 습관은 그룹 없음으로
export const addGroup = (name: string, order: number) =>
  db.groups.add({ id: uid(), name, order, collapsed: false });
export const saveGroup = (g: Group) => db.groups.put(g);
export async function deleteGroup(id: string) {
  await db.transaction('rw', db.groups, db.habits, async () => {
    await db.groups.delete(id);
    await db.habits.filter((h) => h.mainGroupId === id).modify({ mainGroupId: undefined });
  });
}

// AI 그룹안 전체 적용 (ADR-0039): 기존 그룹을 지우고 제안 그룹을 만든 뒤 모든 항목의 주 그룹을 다시 매긴다
export async function applyGroupPlan(plan: GroupDraft[]) {
  await db.transaction('rw', db.groups, db.habits, async () => {
    await db.groups.clear();
    const of = new Map<string, string>();
    for (const [order, g] of plan.entries()) {
      const id = uid();
      await db.groups.add({ id, name: g.name, order, collapsed: false });
      for (const h of g.habitIds) of.set(h, id);
    }
    await db.habits.toCollection().modify((h) => {
      h.mainGroupId = of.get(h.id);
    });
  });
}

// 설정의 그룹 끌어 옮기기 (ADR-0050): 받은 순서대로 0부터 다시 매긴다
export const saveGroupOrder = (ids: string[]) =>
  db.transaction('rw', db.groups, () => Promise.all(ids.map((id, order) => db.groups.update(id, { order }))));

// 순서 변경 화면 저장 (ADR-0045): 목록에 있는 루틴의 순서·주 그룹을 한 번에. 목록 밖 항목은 그 뒤로
export async function saveOrder(items: { id: string; order: number; mainGroupId?: string }[]) {
  await db.transaction('rw', db.habits, async () => {
    const of = new Map(items.map((x) => [x.id, x]));
    const rest = (await db.habits.orderBy('order').toArray()).filter((h) => !of.has(h.id));
    await db.habits.bulkPut([
      ...(await db.habits.bulkGet(items.map((x) => x.id)))
        .filter((h) => !!h)
        .map((h) => ({ ...h, order: of.get(h.id)!.order, mainGroupId: of.get(h.id)!.mainGroupId })),
      ...rest.map((h, i) => ({ ...h, order: items.length + i })),
    ]);
  });
}

async function renumber() {
  const hs = await db.habits.orderBy('order').toArray();
  await db.habits.bulkPut(hs.map((h, i) => ({ ...h, order: i })));
}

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
// 반복(days)이면 루틴 또는 주기 일정, 시각이 있으면 그 시각 알림 (ADR-0033). 한 번이면 시각은 약속·마감 시각 (ADR-0052)
export async function addTodos(list: ParsedTodo[], order: number, now: number, today: string) {
  for (const [i, { name, date, start, days, until, time, meeting, routine, memo }] of list.entries()) {
    const rep = !!days?.length;
    await saveHabit(
      {
        id: uid(),
        name,
        ...(memo ? { memo } : {}),
        icon: rep ? (routine ? '🔁' : '📅') : '📝',
        color: rep && routine ? 'green' : 'blue',
        ...(rep
          ? { type: 'good' as const, startsOn: start ?? today, ...(until ? { endsOn: until } : {}), ...(routine ? {} : { inSchedule: true }) }
          : { type: 'todo' as const, startsOn: start ?? (date < today ? date : today), endsOn: date, ...(time ? { dueTime: time } : {}), ...(meeting ? { meeting } : {}) }),
        streakEnabled: rep && !!routine,
        excludeFromDailyProgress: false,
        reminder: rep && time ? { enabled: true, mode: 'custom', times: [time] } : { enabled: false, mode: 'auto', times: [] },
        order: order + i,
        archived: false,
        createdAt: now,
      },
      rep && days!.length < 7 ? { kind: 'weekdays', days: days! } : { kind: 'daily' },
      { value: 1, unit: 'check', interval: 'day' },
      today,
    );
  }
}

// 에이전트 대화 (ADR-0062): 최근 MAX_CHATS개만 남긴다
const MAX_CHATS = 50;
export const saveChat = (m: ChatMsg) => db.chats.put(m);
export const clearChats = () => db.chats.clear();
export async function trimChats() {
  const n = await db.chats.count();
  if (n > MAX_CHATS) await db.chats.bulkDelete(await db.chats.orderBy('ts').limit(n - MAX_CHATS).primaryKeys());
}
