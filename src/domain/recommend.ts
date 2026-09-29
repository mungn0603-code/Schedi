import type { Category, Difficulty, Goal, HabitType, RepeatRule, TimeOfDay } from './types';

// 루틴 추천 (ADR-0032). AI가 만든 추천을 규칙으로 걸러 쓰고, 키가 없으면 내장 목록을 쓴다
export interface Suggestion {
  name: string;
  icon: string;
  days: number[]; // 0=일. 7개면 매일
  goal: Goal;
  reason?: string;
}

export const MAX_SUGGESTIONS = 8;
const MAX_NAME = 30;
const MAX_REASON = 80;
const MAX_VALUE = 600;
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const UNITS = ['check', 'count', 'minutes'] as const;
const key = (s: string) => s.trim().toLowerCase();

// 신뢰 경계: 이름이 짧고 이미 있는 루틴과 겹치지 않는 것만. 요일·목표가 틀리면 매일·체크 1회로
export function cleanSuggestions(raw: unknown, existing: string[]): Suggestion[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set(existing.map(key));
  const out: Suggestion[] = [];
  for (const x of raw) {
    const name = typeof x?.name === 'string' ? x.name.replace(/\s+/g, ' ').trim() : '';
    if (!name || name.length > MAX_NAME || seen.has(key(name))) continue;
    seen.add(key(name));
    const icon = typeof x?.icon === 'string' && x.icon.trim() && [...x.icon.trim()].length <= 4 ? x.icon.trim() : '✨';
    const ds = Array.isArray(x?.days) ? [...new Set((x.days as unknown[]).filter((n): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 6))].sort() : [];
    const unit = UNITS.includes(x?.unit) ? (x.unit as (typeof UNITS)[number]) : 'check';
    const v = Number(x?.value);
    const value = unit === 'check' || !Number.isInteger(v) || v < 1 || v > MAX_VALUE ? 1 : v;
    const reason = typeof x?.reason === 'string' && x.reason.trim() ? x.reason.trim().slice(0, MAX_REASON) : undefined;
    out.push({ name, icon, days: ds.length ? ds : ALL_DAYS, goal: { value: unit === 'check' ? 1 : value, unit, interval: 'day' }, ...(reason ? { reason } : {}) });
    if (out.length === MAX_SUGGESTIONS) break;
  }
  return out;
}

export interface Template {
  id: string; // 이름은 i18n `templates.<id>`
  icon: string;
  color: string;
  category: Category;
  time: TimeOfDay | 'any';
  difficulty: Difficulty;
  type: HabitType;
  goal: Goal;
  rule?: RepeatRule;
}

const g = (value: number, unit: Goal['unit'] = 'check', interval: Goal['interval'] = 'day'): Goal => ({ value, unit, interval });

// 키가 없을 때 쓰는 내장 목록 (ADR-0010, ADR-0032). 이름은 i18n `templates.<id>`
export const CATALOG: Template[] = [
  { id: 'water', icon: '💧', color: 'cyan', category: 'health', time: 'any', difficulty: 'easy', type: 'good', goal: g(8, 'count') },
  { id: 'vitamins', icon: '💊', color: 'teal', category: 'health', time: 'morning', difficulty: 'easy', type: 'good', goal: g(1) },
  { id: 'floss', icon: '🦷', color: 'cyan', category: 'health', time: 'evening', difficulty: 'easy', type: 'good', goal: g(1) },
  { id: 'fruit', icon: '🍎', color: 'red', category: 'health', time: 'day', difficulty: 'easy', type: 'good', goal: g(2, 'count') },
  { id: 'salad', icon: '🥗', color: 'lime', category: 'health', time: 'day', difficulty: 'medium', type: 'good', goal: g(1) },
  { id: 'walk', icon: '🚶', color: 'green', category: 'exercise', time: 'any', difficulty: 'easy', type: 'good', goal: g(30, 'minutes') },
  { id: 'stretch', icon: '🧘', color: 'teal', category: 'exercise', time: 'morning', difficulty: 'easy', type: 'good', goal: g(10, 'minutes') },
  { id: 'pushups', icon: '💪', color: 'orange', category: 'exercise', time: 'any', difficulty: 'medium', type: 'good', goal: g(30, 'count') },
  { id: 'cycle', icon: '🚴', color: 'lime', category: 'exercise', time: 'day', difficulty: 'medium', type: 'good', goal: g(90, 'minutes', 'week') },
  { id: 'run', icon: '🏃', color: 'green', category: 'exercise', time: 'morning', difficulty: 'hard', type: 'good', goal: g(30, 'minutes'), rule: { kind: 'weekdays', days: [1, 3, 5] } },
  { id: 'gym', icon: '💪', color: 'purple', category: 'exercise', time: 'evening', difficulty: 'hard', type: 'good', goal: g(3, 'check', 'week') },
  { id: 'read', icon: '📖', color: 'blue', category: 'study', time: 'evening', difficulty: 'easy', type: 'good', goal: g(20, 'minutes') },
  { id: 'language', icon: '🗣️', color: 'indigo', category: 'study', time: 'any', difficulty: 'medium', type: 'good', goal: g(15, 'minutes') },
  { id: 'coding', icon: '💻', color: 'indigo', category: 'study', time: 'day', difficulty: 'medium', type: 'good', goal: g(30, 'minutes') },
  { id: 'instrument', icon: '🎸', color: 'orange', category: 'study', time: 'evening', difficulty: 'medium', type: 'good', goal: g(20, 'minutes') },
  { id: 'deepWork', icon: '🎯', color: 'red', category: 'study', time: 'morning', difficulty: 'hard', type: 'good', goal: g(2, 'hours') },
  { id: 'meditate', icon: '🧘', color: 'purple', category: 'mind', time: 'morning', difficulty: 'easy', type: 'good', goal: g(10, 'minutes') },
  { id: 'gratitude', icon: '🙏', color: 'amber', category: 'mind', time: 'evening', difficulty: 'easy', type: 'good', goal: g(1) },
  { id: 'journal', icon: '✍️', color: 'amber', category: 'mind', time: 'evening', difficulty: 'medium', type: 'good', goal: g(1) },
  { id: 'sunlight', icon: '🌅', color: 'yellow', category: 'mind', time: 'morning', difficulty: 'easy', type: 'good', goal: g(1) },
  { id: 'wakeOnTime', icon: '⏰', color: 'amber', category: 'sleep', time: 'morning', difficulty: 'medium', type: 'good', goal: g(1) },
  { id: 'sleepOnTime', icon: '🛌', color: 'indigo', category: 'sleep', time: 'evening', difficulty: 'medium', type: 'good', goal: g(1) },
  { id: 'screenOff', icon: '📱', color: 'blue', category: 'sleep', time: 'evening', difficulty: 'hard', type: 'good', goal: g(1) },
  { id: 'makeBed', icon: '🛌', color: 'purple', category: 'tidy', time: 'morning', difficulty: 'easy', type: 'good', goal: g(1) },
  { id: 'planDay', icon: '📝', color: 'blue', category: 'tidy', time: 'morning', difficulty: 'easy', type: 'good', goal: g(1) },
  { id: 'tidyDesk', icon: '🧹', color: 'lime', category: 'tidy', time: 'evening', difficulty: 'easy', type: 'good', goal: g(1) },
  { id: 'budget', icon: '💰', color: 'green', category: 'tidy', time: 'evening', difficulty: 'medium', type: 'good', goal: g(1) },
  { id: 'sugar', icon: '🍬', color: 'pink', category: 'restraint', time: 'any', difficulty: 'medium', type: 'bad', goal: g(1, 'count') },
  { id: 'sns', icon: '📱', color: 'orange', category: 'restraint', time: 'any', difficulty: 'medium', type: 'bad', goal: g(60, 'minutes') },
  { id: 'games', icon: '🎮', color: 'purple', category: 'restraint', time: 'evening', difficulty: 'medium', type: 'bad', goal: g(1, 'hours') },
  { id: 'alcohol', icon: '🍺', color: 'amber', category: 'restraint', time: 'evening', difficulty: 'medium', type: 'bad', goal: g(2, 'count', 'week') },
  { id: 'smoking', icon: '🚭', color: 'red', category: 'restraint', time: 'any', difficulty: 'hard', type: 'bad', goal: g(1, 'count') },
];
