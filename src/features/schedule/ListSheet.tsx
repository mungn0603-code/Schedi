import { useTranslation } from 'react-i18next';
import { Sheet, Toggle } from '../../components/ui';
import { swapOrder } from '../../db/actions';
import { isRoutine } from '../../domain/schedule';
import type { SortMode } from '../../domain/types';
import { useStore } from '../../store';

// 루틴 목록 설정: 정렬, 숨기기, 완료 그룹 접기, 기본 순서 ↑↓ (ADR-0037)
export function ListSheet({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const s = useStore();
  const st = s.settings;
  const routines = s.list.filter((hd) => isRoutine(hd) && !hd.habit.archived).map((hd) => hd.habit);
  const move = (i: number, j: number) => s.run(() => swapOrder('habits', routines[i].id, routines[j].id));
  return (
    <Sheet onClose={onClose}>
      <div className="sheet-title">{t('list.title')}</div>
      <div className="form">
        <label className="field row">
          <span>{t('list.sort')}</span>
          <select value={st.sortMode} onChange={(e) => s.setSettings({ sortMode: e.target.value as SortMode })}>
            {(['default', 'progress', 'doneLast'] as const).map((x) => <option key={x} value={x}>{t(`list.sorts.${x}`)}</option>)}
          </select>
        </label>
        <Toggle label={t('list.hideCompleted')} checked={st.hideCompleted} onChange={(v) => s.setSettings({ hideCompleted: v })} />
        <Toggle label={t('list.hideFailed')} checked={st.hideFailed} onChange={(v) => s.setSettings({ hideFailed: v })} />
        <Toggle label={t('list.hideSkipped')} checked={st.hideSkipped} onChange={(v) => s.setSettings({ hideSkipped: v })} />
        <Toggle label={t('list.collapseDoneGroups')} checked={st.collapseDoneGroups} onChange={(v) => s.setSettings({ collapseDoneGroups: v })} />
        <p className="hint">{t('list.groupsHint')}</p>
        {routines.length > 1 && (
          <>
            <h2>{t('list.order')}</h2>
            <ul className="stat-list">
              {routines.map((h, i) => (
                <li key={h.id}>
                  <span>{h.icon} {h.name}</span>
                  <span className="inline">
                    <button className="text-btn" disabled={i === 0} onClick={() => move(i, i - 1)} aria-label={t('list.up')}>↑</button>
                    <button className="text-btn" disabled={i === routines.length - 1} onClick={() => move(i, i + 1)} aria-label={t('list.down')}>↓</button>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Sheet>
  );
}
