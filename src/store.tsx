import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import i18n from './i18n';
import { db, DEFAULT_SETTINGS } from './db/db';
import { logicalDate } from './domain/date';
import { computeReminders } from './domain/reminders';
import { syncPush } from './services/push';
import type {
  Achievement,
  AppEvent,
  Ctx,
  DayMark,
  Group,
  Habit,
  HabitData,
  Log,
  RepeatPlan,
  Settings,
  TimerState,
  Vacation,
} from './domain/types';

interface Data {
  habits: Habit[];
  plans: RepeatPlan[];
  logs: Log[];
  dayMarks: DayMark[];
  groups: Group[];
  vacations: Vacation[];
  achievements: Achievement[];
  timers: TimerState[];
  events: AppEvent[];
  settings: Settings;
}

interface Store extends Data {
  now: number;
  ctx: Ctx;
  list: HabitData[]; // 보관 포함, order 순
  byId: Map<string, HabitData>;
  run: (fn: () => Promise<unknown>) => Promise<void>;
  setSettings: (s: Partial<Settings>) => Promise<void>;
}

const StoreCtx = createContext<Store | null>(null);
export const useStore = () => useContext(StoreCtx)!;

async function load(): Promise<Data> {
  const [habits, plans, logs, dayMarks, groups, vacations, achievements, timers, events, s] = await Promise.all([
    db.habits.orderBy('order').toArray(),
    db.plans.toArray(),
    db.logs.orderBy('timestamp').toArray(),
    db.dayMarks.toArray(),
    db.groups.orderBy('order').toArray(),
    db.vacations.toArray(),
    db.achievements.toArray(),
    db.timers.toArray(),
    db.events.orderBy('ts').toArray(),
    db.settings.get('app'),
  ]);
  return {
    habits,
    plans,
    logs,
    dayMarks,
    groups,
    vacations,
    achievements,
    timers,
    events,
    settings: { ...DEFAULT_SETTINGS, ...s },
  };
}

function index(d: Data) {
  const byId = new Map<string, HabitData>();
  for (const habit of d.habits) byId.set(habit.id, { habit, plans: [], logs: [], marks: [] });
  for (const p of d.plans) byId.get(p.habitId)?.plans.push(p);
  for (const l of d.logs) byId.get(l.habitId)?.logs.push(l);
  for (const m of d.dayMarks) byId.get(m.habitId)?.marks.push(m);
  return byId;
}

// ponytail: 쓰기마다 전체 재로딩. 기록 수만 건 이상에서 느려지면 테이블별 갱신으로
export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Data | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const reload = useCallback(async () => {
    const d = await load();
    setData(d);
    setNow(Date.now());
    return d;
  }, []);

  useEffect(() => {
    navigator.storage?.persist?.();
    reload();
    const tick = () => setNow(Date.now());
    const id = setInterval(tick, 30_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [reload]);

  useEffect(() => {
    if (data) i18n.changeLanguage(data.settings.language);
  }, [data]);

  // 알림을 켰으면 데이터가 바뀔 때마다 향후 알림 목록을 서버에 올린다 (ADR-0012)
  useEffect(() => {
    const deviceId = data?.settings.pushDeviceId;
    if (!data || !deviceId) return;
    const id = setTimeout(() => {
      const t = Date.now();
      // 그룹 화면을 없애 그룹별 알림 끄기는 적용하지 않는다 (ADR-0026)
      const rows = computeReminders([...index(data).values()], [], data.vacations, makeCtx(data.settings, t), t, i18n.t('push.body'));
      syncPush(deviceId, rows).catch((e) => console.warn('push sync', e));
    }, 1500);
    return () => clearTimeout(id);
  }, [data]);

  const run = useCallback(
    async (fn: () => Promise<unknown>) => {
      await fn();
      await reload();
    },
    [reload],
  );

  const store = useMemo<Store | null>(() => {
    if (!data) return null;
    const byId = index(data);
    return {
      ...data,
      now,
      ctx: makeCtx(data.settings, now),
      list: [...byId.values()],
      byId,
      run,
      setSettings: (s) => run(() => db.settings.put({ ...data.settings, ...s, id: 'app' })),
    };
  }, [data, now, run]);

  if (!store) return null;
  return <StoreCtx.Provider value={store}>{children}</StoreCtx.Provider>;
}

const makeCtx = (s: Settings, now: number): Ctx => ({
  dayStartsAt: s.dayStartsAt,
  weekStartsOn: s.weekStartsOn,
  today: logicalDate(now, s.dayStartsAt),
});

