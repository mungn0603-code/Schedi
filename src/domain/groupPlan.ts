// AI B: 그룹 정리 제안 (ADR-0039). 한 루틴은 그룹 하나(mainGroupId)
export interface GroupDraft {
  name: string;
  habitIds: string[];
}

const MAX_GROUPS = 8;
const MAX_NAME = 20;

// items는 AI에 준 루틴 번호. 이름 중복·빈 그룹은 버리고, 한 루틴은 처음 나온 그룹에만. 그룹이 하나도 없으면 null(오류)
export function cleanGroupPlan(raw: unknown, ids: string[]): GroupDraft[] | null {
  const groups = raw && typeof raw === 'object' ? (raw as { groups?: unknown }).groups : undefined;
  if (!Array.isArray(groups)) return null;
  const used = new Set<string>();
  const names = new Set<string>();
  const out: GroupDraft[] = [];
  for (const g of groups) {
    if (!g || typeof g !== 'object') continue;
    const { name: n, items } = g as { name?: unknown; items?: unknown };
    const name = typeof n === 'string' ? n.trim().slice(0, MAX_NAME) : '';
    if (!name || names.has(name) || !Array.isArray(items)) continue;
    const habitIds = items
      .filter((i): i is number => Number.isInteger(i) && i >= 0 && i < ids.length)
      .map((i) => ids[i])
      .filter((id) => !used.has(id) && used.add(id));
    if (!habitIds.length) continue;
    names.add(name);
    out.push({ name, habitIds });
    if (out.length === MAX_GROUPS) break;
  }
  return out.length ? out : null;
}
