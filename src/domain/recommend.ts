import type { Category, Difficulty, Goal, HabitType, RecommendPrefs, RepeatRule, TimeOfDay } from './types';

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

// 기기 안 내장 습관 목록 (SPEC 5.10, ADR-0010)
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

export type Reason = 'category' | 'time' | 'difficulty' | 'easyStart' | 'nextStep';

export interface Suggestion {
  template: Template;
  score: number;
  reasons: Reason[];
}

export interface RecommendInput {
  prefs: RecommendPrefs;
  usedTemplateIds: Set<string>; // 이미 만든 습관
  overallRate: number | null; // 최근 성공률
  categoryRates: Partial<Record<Category, number>>; // 템플릿에서 만든 습관의 분야별 성공률
}

// 기준값은 [가정] (ADR-0010)
export const LOW_RATE = 0.6;
export const MASTERED_RATE = 0.8;

export function recommend(input: RecommendInput, catalog = CATALOG): Suggestion[] {
  const { prefs, usedTemplateIds, overallRate, categoryRates } = input;
  const out: Suggestion[] = [];
  for (const t of catalog) {
    if (usedTemplateIds.has(t.id)) continue;
    let score = 0;
    const reasons: Reason[] = [];
    if (prefs.categories.includes(t.category)) {
      score += 3;
      reasons.push('category');
    }
    if (t.time !== 'any' && prefs.times.includes(t.time)) {
      score += 2;
      reasons.push('time');
    }
    if (prefs.difficulty !== 'any' && prefs.difficulty === t.difficulty) {
      score += 2;
      reasons.push('difficulty');
    }
    if (overallRate !== null && overallRate < LOW_RATE && t.difficulty === 'easy') {
      score += 2;
      reasons.push('easyStart');
    }
    if ((categoryRates[t.category] ?? 0) >= MASTERED_RATE && t.difficulty !== 'easy') {
      score += 2;
      reasons.push('nextStep');
    }
    out.push({ template: t, score, reasons });
  }
  // 동점이면 목록 순서 유지 (Array.prototype.sort는 안정 정렬)
  return out.sort((a, b) => b.score - a.score);
}
