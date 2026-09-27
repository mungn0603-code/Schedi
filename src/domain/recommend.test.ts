import { describe, expect, it } from 'vitest';
import { habitInsights, tierOf, weakestDay, weekdayRates } from './insights';
import { recommend, type Template } from './recommend';
import type { HabitData, RecommendPrefs } from './types';

const t = (id: string, o: Partial<Template> = {}): Template => ({
  id,
  icon: '',
  color: '',
  category: 'health',
  time: 'any',
  difficulty: 'easy',
  type: 'good',
  goal: { value: 1, unit: 'check', interval: 'day' },
  ...o,
});
const prefs = (p: Partial<RecommendPrefs> = {}): RecommendPrefs => ({ categories: [], times: [], difficulty: 'any', ...p });
const base = { usedTemplateIds: new Set<string>(), overallRate: null, categoryRates: {} };
const ids = (xs: { template: Template }[]) => xs.map((x) => x.template.id);

describe('추천 (SPEC 5.10)', () => {
  const cat = [
    t('a', { category: 'health', difficulty: 'hard' }),
    t('b', { category: 'study', time: 'morning' }),
    t('c', { category: 'study', difficulty: 'medium' }),
  ];
  it('T21 이미 만든 습관은 제외', () => {
    expect(ids(recommend({ ...base, prefs: prefs(), usedTemplateIds: new Set(['b']) }, cat))).toEqual(['a', 'c']);
  });
  it('관심 분야·시간대가 맞을수록 위', () => {
    const r = recommend({ ...base, prefs: prefs({ categories: ['study'], times: ['morning'] }) }, cat);
    expect(ids(r)).toEqual(['b', 'c', 'a']);
    expect(r[0].reasons).toEqual(['category', 'time']);
  });
  it('T22 성공률이 낮으면 쉬운 습관 우선', () => {
    const r = recommend({ ...base, prefs: prefs(), overallRate: 0.4 }, cat);
    expect(r[0].template.id).toBe('b');
    expect(r[0].reasons).toContain('easyStart');
  });
  it('잘 지키는 분야는 다음 단계(쉬움 아닌 것) 우선', () => {
    const r = recommend({ ...base, prefs: prefs(), categoryRates: { study: 0.9 } }, cat);
    expect(ids(r)[0]).toBe('c');
    expect(r[0].reasons).toEqual(['nextStep']);
  });
});

// 2026-06-01 월요일
const ts = (d: number) => new Date(2026, 5, d, 12).getTime();
const day = (d: number) => `2026-06-${String(d).padStart(2, '0')}`;
function habit(id: string, done: number[]): HabitData {
  return {
    habit: { id, name: id, icon: '', color: '', type: 'good', startsOn: day(1), secondaryGroupIds: [], streakEnabled: true, excludeFromDailyProgress: false, reminder: { enabled: false, mode: 'auto', times: [] }, order: 0, archived: false, createdAt: 0 },
    plans: [{ id: 'p', habitId: id, effectiveFrom: day(1), rule: { kind: 'daily' }, goal: { value: 1, unit: 'check', interval: 'day' } }],
    logs: done.map((d, i) => ({ id: `${id}${i}`, habitId: id, timestamp: ts(d), value: 1 })),
    marks: [],
  };
}

describe('강점·약점 (SPEC 5.4)', () => {
  const ctx = { dayStartsAt: '04:00', weekStartsOn: 1, today: day(11) }; // 6/1~6/10 종료
  it('T23 성공률로 잘 지킴·흔들림·어려움 분류', () => {
    const all = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const r = habitInsights([habit('s', all), habit('m', [1, 2, 3, 4, 5, 6]), habit('h', [1, 2])], [], ctx);
    expect(r.map((x) => [x.hd.habit.id, x.tier, x.missed])).toEqual([
      ['s', 'strong', 0],
      ['m', 'shaky', 4],
      ['h', 'hard', 8],
    ]);
    expect([tierOf(0.8), tierOf(0.79), tierOf(0.5), tierOf(0.49)]).toEqual(['strong', 'shaky', 'shaky', 'hard']);
  });
  it('T24 가장 약한 요일', () => {
    // 월(1,8)·화(2,9)만 놓침 → 월·화 0%, 나머지 100%. 동률이면 앞선 요일(월)
    const rates = weekdayRates([habit('x', [3, 4, 5, 6, 7, 10])], [], ctx);
    expect(rates[1]).toBe(0);
    expect(rates[3]).toBe(1);
    expect(weakestDay(rates)).toBe(1);
  });
});

it('모든 추천 템플릿에 ko·en 이름이 있다', async () => {
  const { CATALOG } = await import('./recommend');
  const ko = (await import('../i18n/ko.json')).default.templates as Record<string, string>;
  const en = (await import('../i18n/en.json')).default.templates as Record<string, string>;
  expect(CATALOG.filter((x) => !ko[x.id] || !en[x.id]).map((x) => x.id)).toEqual([]);
  expect(new Set(CATALOG.map((x) => x.id)).size).toBe(CATALOG.length);
});
