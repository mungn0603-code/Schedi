import { useTranslation } from 'react-i18next';
import { Sheet } from '../../components/ui';
import { applyGroupPlan } from '../../db/actions';
import type { GroupDraft } from '../../domain/groupPlan';
import type { Habit } from '../../domain/types';
import { useStore } from '../../store';

type Col = { name: string; items: Habit[] };

// AI 그룹 정리 (ADR-0039): 현재 그룹과 제안을 나란히, [전체 적용 / 취소]
export function GroupSuggest({ plan, routines, onClose }: { plan: GroupDraft[]; routines: Habit[]; onClose: () => void }) {
  const { t } = useTranslation();
  const s = useStore();
  const none = t('editor.noGroup');
  const cols = (groups: { id: string; name: string }[], groupOf: (h: Habit) => string | undefined): Col[] => {
    const out: Col[] = groups.map((g) => ({ name: g.name, items: routines.filter((h) => groupOf(h) === g.id) }));
    const rest = routines.filter((h) => !groups.some((g) => g.id === groupOf(h)));
    return [...out, ...(rest.length ? [{ name: none, items: rest }] : [])].filter((c) => c.items.length);
  };
  const current = cols(s.groups, (h) => h.mainGroupId);
  const proposal = cols(
    plan.map((g, i) => ({ id: String(i), name: g.name })),
    (h) => {
      const i = plan.findIndex((g) => g.habitIds.includes(h.id));
      return i < 0 ? undefined : String(i);
    },
  );
  const column = (title: string, cs: Col[]) => (
    <div>
      <h3>{title}</h3>
      {cs.map((c) => (
        <div key={c.name} className="compare-group">
          <b>{c.name}</b>
          {c.items.map((h) => <div key={h.id} className="muted">{h.icon} {h.name}</div>)}
        </div>
      ))}
    </div>
  );

  return (
    <Sheet onClose={onClose}>
      <div className="sheet-title">{t('groupAi.title')}</div>
      <div className="compare">
        {column(t('groupAi.current'), current)}
        {column(t('groupAi.proposal'), proposal)}
      </div>
      <p className="hint">{t('groupAi.hint')}</p>
      <div className="inline">
        <button className="btn primary" onClick={async () => { await s.run(() => applyGroupPlan(plan)); onClose(); }}>{t('groupAi.applyAll')}</button>
        <button className="btn" onClick={onClose}>{t('groupAi.cancel')}</button>
      </div>
    </Sheet>
  );
}
