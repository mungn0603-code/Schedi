import Dexie, { type EntityTable, type Table } from 'dexie';
import type {
  Achievement,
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
  achievements: EntityTable<Achievement, 'id'>;
  timers: EntityTable<TimerState, 'habitId'>;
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

export const TABLES = [
  'habits',
  'plans',
  'logs',
  'dayMarks',
  'groups',
  'vacations',
  'settings',
  'achievements',
] as const;

export const DEFAULT_SETTINGS: Settings = {
  language: navigator.language.startsWith('ko') ? 'ko' : 'en',
  theme: 'dark',
  accentColor: 'orange',
  dayStartsAt: '04:00',
  weekStartsOn: 1,
  hideCompleted: false,
  hideFailed: false,
  hideSkipped: false,
  statsSectionOrder: ['insights', 'recap', 'calendar', 'streaks', 'success', 'habitChart', 'overview'],
  rowChart: 'none',
  progressDisplay: 'fill',
  recommendPrefs: { categories: [], times: [], difficulty: 'any' },
};

export const uid = () => crypto.randomUUID();
