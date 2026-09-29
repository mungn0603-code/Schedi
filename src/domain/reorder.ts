// 순서 변경 화면 (ADR-0045): 그룹별 열에서 항목 하나를 옮긴다. 화면이 확인을 누를 때만 저장
export interface OrderCol {
  group: string | null; // null = 그룹 없음
  ids: string[];
}

// id를 group 열의 index 자리로. 없는 그룹이면 그대로 반환
export function moveItem(cols: OrderCol[], id: string, group: string | null, index: number): OrderCol[] {
  const out = cols.map((c) => ({ ...c, ids: c.ids.filter((x) => x !== id) }));
  const to = out.find((c) => c.group === group);
  if (!to) return cols;
  to.ids.splice(Math.max(0, Math.min(index, to.ids.length)), 0, id);
  return out;
}

// 저장할 값: 위에서부터 order 0, 1, 2 …, 주 그룹
export const flatten = (cols: OrderCol[]) =>
  cols.flatMap((c) => c.ids.map((id) => ({ id, mainGroupId: c.group ?? undefined }))).map((x, order) => ({ ...x, order }));
