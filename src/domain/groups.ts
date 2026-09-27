import type { Group, Habit } from './types';

export interface Section {
  group: Group | null; // null = 그룹 없음
  habits: Habit[];
}

// 주 그룹과 보조 그룹 모두의 섹션에 표시 (SPEC 5.1, T18)
export function sections(habits: Habit[], groups: Group[]): Section[] {
  const byOrder = <T extends { order: number }>(a: T, b: T) => a.order - b.order;
  const hs = [...habits].sort(byOrder);
  const inGroup = (h: Habit, id: string) => h.mainGroupId === id || h.secondaryGroupIds.includes(id);
  const ungrouped = hs.filter((h) => !h.mainGroupId && !h.secondaryGroupIds.length);
  return [
    ...(ungrouped.length ? [{ group: null, habits: ungrouped }] : []),
    ...[...groups].sort(byOrder).map((g) => ({ group: g, habits: hs.filter((h) => inGroup(h, g.id)) })),
  ];
}
