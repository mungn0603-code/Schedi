import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { rowChartOf } from '../../domain/schedule';
import type { RowChart, Settings, SortMode } from '../../domain/types';
import { useStore } from '../../store';

const SORTS: SortMode[] = ['default', 'progress', 'doneLast'];
const CHARTS: RowChart[] = ['none', 'bar', 'line'];
const CLOSE_MS = 160; // 닫힘 애니메이션 길이 (CSS menu-out과 같게)

// 목록 메뉴 (ADR-0045, ADR-0047): ☰ 자리에서 부풀듯 열린다. 하위 선택은 누른 항목이 떠오르고 아래로 펼쳐진다.
// 일정 = 숨기기·초기화, 루틴 = 정렬·진행률 보기·숨기기·그룹 접기·순서 변경·초기화
export function ListMenu({ view, onClose, onReorder }: { view: 'todos' | 'routines'; onClose: () => void; onReorder: () => void }) {
  const { t } = useTranslation();
  const s = useStore();
  const st = s.settings;
  const set = (p: Partial<Settings>) => s.setSettings(p);
  const [open, setOpen] = useState<'sort' | 'chart' | null>(null);
  const [closing, setClosing] = useState(false);
  const close = (after?: () => void) => {
    setClosing(true);
    setTimeout(() => {
      onClose();
      after?.();
    }, CLOSE_MS);
  };
  const routine = view === 'routines';
  const hide = routine
    ? ([['hideCompleted', 'list.hideCompleted'], ['hideFailed', 'list.hideFailed'], ['hideSkipped', 'list.hideSkipped']] as const)
    : ([['todoHideCompleted', 'list.hideCompleted'], ['todoHideFailed', 'list.hideFailed'], ['todoHideSkipped', 'list.hideSkipped']] as const);
  // 필터 초기화: 정렬·숨기기·그룹 접기를 기본값으로. 진행률 보기는 표시 설정이라 그대로
  const reset: Partial<Settings> = routine
    ? { sortMode: 'doneLast', hideCompleted: false, hideFailed: false, hideSkipped: false, collapseDoneGroups: false }
    : { todoHideCompleted: false, todoHideFailed: false, todoHideSkipped: false };
  const isDefault = Object.entries(reset).every(([k, v]) => st[k as keyof Settings] === v);
  const dim = (key: string) => (open && open !== key ? ' dim' : '');

  // 누른 항목은 떠오르고 선택지는 grid 행 높이로 펼쳐진다. 고르면 메뉴를 닫는다
  const choice = <T extends string>(key: 'sort' | 'chart', label: string, current: T, items: T[], text: (x: T) => string, pick: (x: T) => void) => (
    <div className={`menu-choice${open === key ? ' lifted' : ''}${dim(key)}`}>
      <button className="menu-item" aria-expanded={open === key} onClick={() => setOpen(open === key ? null : key)}>
        <span>
          {label}
          <small>{text(current)}</small>
        </span>
        <span className="chev" aria-hidden>›</span>
      </button>
      <div className="menu-sub" aria-hidden={open !== key}>
        <div>
          {items.map((x, i) => (
            <button key={x} className="menu-item sub" style={{ animationDelay: `${i * 30}ms` }} tabIndex={open === key ? 0 : -1} onClick={() => { pick(x); close(); }}>
              <span>{text(x)}</span>
              {x === current && <span aria-hidden>✓</span>}
            </button>
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <div className={`menu-backdrop${closing ? ' closing' : ''}`} onClick={() => close()}>
      <div className={`list-menu${open ? ' has-open' : ''}`} role="menu" onClick={(e) => e.stopPropagation()}>
        {routine && choice('sort', t('list.sort'), st.sortMode, SORTS, (x) => t(`list.sorts.${x}`), (x) => set({ sortMode: x }))}
        {routine && choice('chart', t('list.chart'), rowChartOf(st), CHARTS, (x) => t(`list.charts.${x}`), (x) => set({ rowChart: x }))}
        {hide.map(([k, label]) => (
          <button key={k} className={`menu-item${dim(k)}`} role="menuitemcheckbox" aria-checked={st[k]} onClick={() => set({ [k]: !st[k] } as Partial<Settings>)}>
            <span>{t(label)}</span>
            <span className={`check${st[k] ? ' on' : ''}`} aria-hidden>✓</span>
          </button>
        ))}
        {routine && (
          <button className={`menu-item${dim('collapse')}`} role="menuitemcheckbox" aria-checked={st.collapseDoneGroups} onClick={() => set({ collapseDoneGroups: !st.collapseDoneGroups })}>
            <span>{t('list.collapseDoneGroups')}</span>
            <span className={`check${st.collapseDoneGroups ? ' on' : ''}`} aria-hidden>✓</span>
          </button>
        )}
        {routine && (
          <button className={`menu-item${dim('reorder')}`} onClick={() => close(onReorder)}>
            <span>{t('list.reorder')}</span>
            <span aria-hidden>≡</span>
          </button>
        )}
        <button className={`menu-item danger${dim('reset')}`} disabled={isDefault} onClick={() => set(reset)}>
          <span>{t('list.reset')}</span>
        </button>
      </div>
    </div>
  );
}
