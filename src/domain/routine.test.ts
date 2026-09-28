import { describe, expect, it } from 'vitest';
import { canUndoRoutine, sameNameRoutine, toRoutine, undoRoutine } from './routine';
import type { Habit, HabitData } from './types';

const base: Habit = {
  id: 't1',
  name: '영어 단어 20개',
  icon: '📝',
  color: 'blue',
  type: 'todo',
  startsOn: '2026-09-29',
  endsOn: '2026-09-30',
  secondaryGroupIds: [],
  streakEnabled: false,
  excludeFromDailyProgress: false,
  reminder: { enabled: false, mode: 'auto', times: [] },
  order: 0,
  archived: false,
  createdAt: 0,
};
const hd = (h: Partial<Habit>): HabitData => ({ habit: { ...base, ...h }, plans: [], logs: [], marks: [] });

describe('할 일 → 매일 루틴 (ADR-0022)', () => {
  it('다음 날부터 매일 습관, 마감일 없음', () => {
    const r = toRoutine(base, '2026-09-29');
    expect(r).toMatchObject({ type: 'good', startsOn: '2026-09-30', streakEnabled: true });
    expect(r.endsOn).toBeUndefined();
  });
  it('시작일이 더 뒤인 할 일은 그 시작일부터', () => {
    expect(toRoutine({ ...base, startsOn: '2026-10-05' }, '2026-09-29').startsOn).toBe('2026-10-05');
  });
  it('같은 날 끄면 원래 할 일로', () => {
    const r = toRoutine(base, '2026-09-29');
    expect(canUndoRoutine(r, '2026-09-29')).toBe(true);
    expect(undoRoutine(r)).toEqual(base);
  });
  it('다음 날에는 되돌리기 없음', () => expect(canUndoRoutine(toRoutine(base, '2026-09-29'), '2026-09-30')).toBe(false));
  it('같은 이름 습관이 있으면 찾음 (대소문자·공백 무시, 보관·할 일 제외)', () => {
    expect(sameNameRoutine([hd({ id: 'g', type: 'good', name: ' 영어 단어 20개 ' })], base)?.habit.id).toBe('g');
    expect(sameNameRoutine([hd({ id: 'g', type: 'good', archived: true })], base)).toBeUndefined();
    expect(sameNameRoutine([hd({ id: 't2' })], base)).toBeUndefined();
  });
});
