import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { RowChart, Settings, SortMode } from '../../domain/types';
import { useStore } from '../../store';

const SORTS: SortMode[] = ['default', 'progress', 'doneLast'];
const CHARTS: RowChart[] = ['none', 'grid', 'bar', 'line'];

// 목록 메뉴 (ADR-0045): 왼쪽 위에서 뜬다. 일정 = 진행률 보기·숨기기·초기화, 루틴은 정렬·그룹 접기·순서 변경까지
export function ListMenu({ view, onClose, onReorder }: { view: 'todos' | 'routines'; onClose: () => void; onReorder: () => void }) {
  const { t } = useTranslation();
  const s = useStore();
  const st = s.settings;
  const set = (p: Partial<Settings>) => s.setSettings(p);
  const [open, setOpen] = useState<'sort' | 'chart' | null>(null);
  const routine = view === 'routines';
  const hide = routine
    ? ([['hideCompleted', 'list.hideCompleted'], ['hideFailed', 'list.hideFailed'], ['hideSkipped', 'list.hideSkipped']] as const)
    : ([['todoHideCompleted', 'list.hideCompleted'], ['todoHideFailed', 'list.hideFailed'], ['todoHideSkipped', 'list.hideSkipped']] as const);
  // 필터 초기화: 정렬·숨기기·그룹 접기를 기본값으로. 진행률 보기는 표시 설정이라 그대로
  const reset: Partial<Settings> = routine
    ? { sortMode: 'doneLast', hideCompleted: false, hideFailed: false, hideSkipped: false, collapseDoneGroups: false }
    : { todoHideCompleted: false, todoHideFailed: false, todoHideSkipped: false };
  const isDefault = Object.entries(reset).every(([k, v]) => st[k as keyof Settings] === v);

  const choice = <T extends string>(key: 'sort' | 'chart', label: string, value: string, items: T[], text: (x: T) => string, pick: (x: T) => void) => (
    <>
      <button className="menu-item" aria-expanded={open === key} onClick={() => setOpen(open === key ? null : key)}>
        <span>
          {label}
          <small>{value}</small>
        </span>
        <span aria-hidden>{open === key ? '⌄' : '›'}</span>
      </button>
      {open === key && items.map((x) => (
        <button key={x} className="menu-item sub" onClick={() => pick(x)}>
          <span>{text(x)}</span>
          {text(x) === value && <span aria-hidden>✓</span>}
        </button>
      ))}
    </>
  );

  return (
    <div className="menu-backdrop" onClick={onClose}>
      <div className="list-menu" role="menu" onClick={(e) => e.stopPropagation()}>
        {routine && choice('sort', t('list.sort'), t(`list.sorts.${st.sortMode}`), SORTS, (x) => t(`list.sorts.${x}`), (x) => set({ sortMode: x }))}
        {choice('chart', t('list.chart'), t(`list.charts.${st.rowChart}`), CHARTS, (x) => t(`list.charts.${x}`), (x) => set({ rowChart: x }))}
        {hide.map(([k, label]) => (
          <button key={k} className="menu-item" role="menuitemcheckbox" aria-checked={st[k]} onClick={() => set({ [k]: !st[k] } as Partial<Settings>)}>
            <span>{t(label)}</span>
            {st[k] && <span aria-hidden>✓</span>}
          </button>
        ))}
        {routine && (
          <button className="menu-item" role="menuitemcheckbox" aria-checked={st.collapseDoneGroups} onClick={() => set({ collapseDoneGroups: !st.collapseDoneGroups })}>
            <span>{t('list.collapseDoneGroups')}</span>
            {st.collapseDoneGroups && <span aria-hidden>✓</span>}
          </button>
        )}
        {routine && (
          <button className="menu-item" onClick={() => { onClose(); onReorder(); }}>
            <span>{t('list.reorder')}</span>
            <span aria-hidden>≡</span>
          </button>
        )}
        <button className="menu-item danger" disabled={isDefault} onClick={() => set(reset)}>
          <span>{t('list.reset')}</span>
        </button>
      </div>
    </div>
  );
}
