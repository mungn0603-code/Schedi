import { useState, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ruleText } from '../../components/format';
import { colorOf } from '../../components/palette';
import { Sheet } from '../../components/ui';
import { saveOrder } from '../../db/actions';
import { flatten, moveItem, type OrderCol } from '../../domain/reorder';
import { isRoutine } from '../../domain/schedule';
import { planAt } from '../../domain/status';
import { useStore } from '../../store';

// 순서 변경 (ADR-0045): 그룹별로 묶어 보여 주고 ≡를 끌어 순서·그룹을 바꾼다. ✓를 눌러야 저장
export function ReorderSheet({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const s = useStore();
  const routines = s.list.filter((hd) => isRoutine(hd) && !hd.habit.archived).sort((a, b) => a.habit.order - b.habit.order);
  const byId = new Map(routines.map((hd) => [hd.habit.id, hd]));
  const groups = [...s.groups].sort((a, b) => a.order - b.order);
  const known = new Set(groups.map((g) => g.id));
  const groupOf = (id: string) => {
    const g = byId.get(id)!.habit.mainGroupId;
    return g && known.has(g) ? g : null;
  };
  const [cols, setCols] = useState<OrderCol[]>(() =>
    [null, ...groups.map((g) => g.id)].map((group) => ({ group, ids: routines.map((hd) => hd.habit.id).filter((id) => groupOf(id) === group) })),
  );
  const [drag, setDrag] = useState<string | null>(null);

  // 손가락 아래 행(또는 그룹 머리)을 찾아 그 자리로 옮긴다
  const onMove = (e: PointerEvent) => {
    if (!drag) return;
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-rid], [data-gid]');
    if (!el) return;
    const rid = el.dataset.rid;
    if (rid === drag) return;
    const group = (rid ? el.dataset.group : el.dataset.gid) || null;
    const col = cols.find((c) => c.group === group);
    if (!col) return;
    setCols(moveItem(cols, drag, group, rid ? col.ids.indexOf(rid) : 0));
  };

  return (
    <Sheet onClose={onClose}>
      <div className="reorder-head">
        <button className="icon-btn" onClick={onClose} aria-label={t('groupAi.cancel')}>✕</button>
        <div className="sheet-title">{t('list.reorder')}</div>
        <button className="icon-btn ok" onClick={async () => { await s.run(() => saveOrder(flatten(cols))); onClose(); }} aria-label={t('common.save')}>✓</button>
      </div>
      <p className="hint">{t('list.reorderHint')}</p>
      {cols.map((c) => (
        <section key={c.group ?? 'none'} className="reorder-group">
          <div className="reorder-group-head" data-gid={c.group ?? ''}>
            {c.group ? groups.find((g) => g.id === c.group)!.name : t('list.noGroup')}
          </div>
          {c.ids.map((id) => {
            const { habit, plans } = byId.get(id)!;
            return (
              <div key={id} className={`reorder-row${drag === id ? ' dragging' : ''}`} data-rid={id} data-group={c.group ?? ''}>
                <span className="habit-icon">{habit.icon}</span>
                <span className="reorder-text">
                  <b style={{ color: colorOf(habit.color) }}>{habit.name}</b>
                  <small>{ruleText(t, planAt(plans, s.ctx.today).rule)}</small>
                </span>
                <span
                  className="drag-handle"
                  aria-label={t('list.dragHandle', { name: habit.name })}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setDrag(id);
                  }}
                  onPointerMove={onMove}
                  onPointerUp={() => setDrag(null)}
                  onPointerCancel={() => setDrag(null)}
                >
                  ≡
                </span>
              </div>
            );
          })}
        </section>
      ))}
    </Sheet>
  );
}
