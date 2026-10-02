import Dexie, { type EntityTable, type Table } from 'dexie';
import type { ChatMsg } from '../domain/agent';
import type {
  AppEvent,
  DayMark,
  Group,
  Habit,
  Log,
  RepeatPlan,
  Settings,
  TimerState,
  Vacation,
} from '../domain/types';

export const db = new Dexie('habits') as Dexie & {
  habits: EntityTable<Habit, 'id'>;
  plans: EntityTable<RepeatPlan, 'id'>;
  logs: EntityTable<Log, 'id'>;
  dayMarks: Table<DayMark, [string, string]>;
  groups: EntityTable<Group, 'id'>;
  vacations: EntityTable<Vacation, 'id'>;
  settings: EntityTable<Settings & { id: 'app' }, 'id'>;
  timers: EntityTable<TimerState, 'habitId'>;
  events: EntityTable<AppEvent, 'id'>;
  chats: EntityTable<ChatMsg, 'id'>;
};

db.version(1).stores({
  habits: 'id, order',
  plans: 'id, habitId',
  logs: 'id, habitId, timestamp',
  dayMarks: '[habitId+date], habitId',
  groups: 'id, order',
  vacations: 'id',
  settings: 'id',
  achievements: 'id, habitId',
  timers: 'habitId',
});
// v2: 단축어 기록 (ADR-0025). 기존 테이블은 그대로라 옮길 데이터 없음
db.version(2).stores({ events: 'id, ts' });
// v3: 쓰지 않는 성취 테이블과 필드 삭제 (ADR-0054)
db.version(3)
  .stores({ achievements: null })
  .upgrade(async (tx) => {
    const drop = (keys: string[]) => (row: Record<string, unknown>) => {
      for (const k of keys) delete row[k];
    };
    await tx.table('habits').toCollection().modify(drop(['secondaryGroupIds', 'templateId', 'fromTodo']));
    await tx.table('groups').toCollection().modify(drop(['notificationsEnabled']));
    await tx.table('settings').toCollection().modify(drop(['statsSectionOrder', 'progressDisplay', 'recommendPrefs']));
  });

// v4: 에이전트 대화 (ADR-0062). 새 테이블만 추가라 옮길 데이터 없음
db.version(4).stores({ chats: 'id, ts' });

// 백업·가져오기 대상. timers와 chats(에이전트 대화, ADR-0062)는 기기에만 둔다
export const TABLES = [
  'habits',
  'plans',
  'logs',
  'dayMarks',
  'groups',
  'vacations',
  'settings',
  'events',
] as const;
// 이 목록의 테이블은 예전 백업 파일에 없어도 빈 목록으로 가져온다
export const OPTIONAL_TABLES: readonly string[] = ['events'];

export const DEFAULT_SETTINGS: Settings = {
  language: navigator.language.startsWith('ko') ? 'ko' : 'en',
  theme: 'dark',
  accentColor: 'orange',
  dayStartsAt: '04:00',
  weekStartsOn: 1,
  hideCompleted: false,
  hideFailed: false,
  hideSkipped: false,
  sortMode: 'doneLast',
  collapseDoneGroups: false,
  todoHideCompleted: false,
  todoHideFailed: false,
  todoHideSkipped: false,
  rowChart: 'none',
};

export const uid = () => crypto.randomUUID();
