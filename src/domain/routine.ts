import { addDays } from './date';
import type { Habit, HabitData } from './types';

// 할 일 → 매일 루틴 (ADR-0022). 할 일도 daily·check 1/day 계획이라 습관 필드만 바꾼다
export function toRoutine(h: Habit, today: string): Habit {
  const { endsOn, ...rest } = h;
  const tomorrow = addDays(today, 1);
  return {
    ...rest,
    type: 'good',
    startsOn: h.startsOn > tomorrow ? h.startsOn : tomorrow,
    streakEnabled: true,
    fromTodo: { on: today, startsOn: h.startsOn, ...(endsOn ? { endsOn } : {}) },
  };
}

// 바꾼 날에만 되돌릴 수 있다. 그 뒤 해제는 습관 쪽에서 보관·삭제
export const canUndoRoutine = (h: Habit, today: string) => h.fromTodo?.on === today;

export function undoRoutine(h: Habit): Habit {
  const { fromTodo, ...rest } = h;
  if (!fromTodo) return h;
  return { ...rest, type: 'todo', startsOn: fromTodo.startsOn, ...(fromTodo.endsOn ? { endsOn: fromTodo.endsOn } : {}), streakEnabled: false };
}

// 이름이 같은 습관(보관 제외)이 있으면 새로 만들지 않는다
export const sameNameRoutine = (list: HabitData[], h: Habit) => {
  const key = h.name.trim().toLowerCase();
  return list.find((x) => x.habit.id !== h.id && x.habit.type !== 'todo' && !x.habit.archived && x.habit.name.trim().toLowerCase() === key);
};
