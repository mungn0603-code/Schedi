import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import i18n from './i18n';
import { db, DEFAULT_SETTINGS } from './db/db';
import { indexData as index, loadData as load, makeCtx, type Data } from './db/load';
import { calendarIcs } from './domain/calendar';
import { computeReminders } from './domain/reminders';
import { syncCalendar } from './services/calendar';
import { syncPush } from './services/push';
import { REMOTE_EVENT } from './services/sync';
import type { Ctx, HabitData, Settings } from './domain/types';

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
    // 다른 기기·MCP의 변경을 받았으면 다시 읽는다 (ADR-0066)
    window.addEventListener(REMOTE_EVENT, reload);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener(REMOTE_EVENT, reload);
    };
  }, [reload]);

  useEffect(() => {
    if (data) i18n.changeLanguage(data.settings.language);
  }, [data]);

  // 시간대가 바뀌었으면 적어 둔다. 서버(MCP)는 시간대를 모르므로 동기화된 이 값으로 날짜를 계산한다 (ADR-0067)
  useEffect(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (data && tz && data.settings.timeZone !== tz) db.settings.put({ ...data.settings, timeZone: tz, id: 'app' }).then(reload);
  }, [data, reload]);

  // 알림을 켰으면 데이터가 바뀔 때마다 향후 알림 목록을 서버에 올린다 (ADR-0012)
  useEffect(() => {
    const deviceId = data?.settings.pushDeviceId;
    if (!data || !deviceId) return;
    const id = setTimeout(() => {
      const t = Date.now();
      const rows = computeReminders([...index(data).values()], data.vacations, makeCtx(data.settings, t), t, i18n.t('push.body'), (h) =>
        h.dueTime ? i18n.t(h.meeting ? 'push.meeting' : 'push.deadline', { time: h.dueTime }) : i18n.t('push.midnight'),
      );
      syncPush(deviceId, rows).catch((e) => console.warn('push sync', e));
    }, 1500);
    return () => clearTimeout(id);
  }, [data]);

  // 캘린더 구독을 켰으면 데이터가 바뀔 때마다 .ics를 서버에 올린다 (ADR-0053)
  useEffect(() => {
    const token = data?.settings.calendarToken;
    if (!data || !token) return;
    const id = setTimeout(() => {
      const t = Date.now();
      const ics = calendarIcs([...index(data).values()], data.vacations, makeCtx(data.settings, t), t, (name) => i18n.t('calendar.deadline', { name }));
      syncCalendar(token, ics).catch((e) => console.warn('calendar sync', e));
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



// 튜토리얼 예시 (ADR-0044): 백업 파일 형식 데이터를 DB에 쓰지 않고 메모리로만 보여준다. 쓰기는 무시
export function DemoStore({ backup, now = backup.exportedAt, children }: {
  backup: { exportedAt: number; data: Record<string, unknown[]> };
  now?: number;
  children: ReactNode;
}) {
  const store = useMemo<Store>(() => {
    const raw = backup.data as unknown as Omit<Data, 'settings' | 'timers'> & { settings: Settings[] };
    const byOrder = <T extends { order: number }>(xs: T[]) => [...xs].sort((a, b) => a.order - b.order);
    const d: Data = {
      ...raw,
      habits: byOrder(raw.habits),
      groups: byOrder(raw.groups),
      timers: [],
      // 예시 화면에서는 백업 안내를 띄우지 않는다
      settings: { ...DEFAULT_SETTINGS, ...raw.settings[0], geminiApiKey: undefined, lastBackupAt: now },
    };
    const byId = index(d);
    return { ...d, now, ctx: makeCtx(d.settings, now), list: [...byId.values()], byId, run: async () => {}, setSettings: async () => {} };
  }, [backup, now]);
  return <StoreCtx.Provider value={store}>{children}</StoreCtx.Provider>;
}
