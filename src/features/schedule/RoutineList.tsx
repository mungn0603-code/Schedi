import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Fold } from '../../components/ui';
import { saveGroup } from '../../db/actions';
import type { RoutineSection, Row } from '../../domain/schedule';
import { useStore } from '../../store';
import { HabitRow } from './HabitRow';

// 루틴 페이지 목록: 그룹 섹션과 접기 (ADR-0037)
export function RoutineList({ secs, date, onMenu }: { secs: RoutineSection[]; date: string; onMenu: (r: Row) => void }) {
  const { t } = useTranslation();
  const s = useStore();
  // 자동으로 접힌(완료) 그룹을 이번에 펼친 것
  const [opened, setOpened] = useState<Set<string>>(new Set());
  const rows = (xs: Row[]) =>
    xs.map((r) => <HabitRow key={r.hd.habit.id} hd={r.hd} period={r.period} date={date} onMenu={() => onMenu(r)} />);

  if (!secs.length) return <p className="empty">{t('today.noRoutines')}</p>;
  return (
    <>
      {secs.map(({ group, rows: xs, left, collapsed }) => {
        if (!group) return <section key="none" className="group">{rows(xs)}</section>;
        const shut = collapsed && !opened.has(group.id);
        const toggle = () => {
          const next = new Set(opened);
          if (shut) next.add(group.id);
          else next.delete(group.id);
          setOpened(next);
          if (shut === group.collapsed) s.run(() => saveGroup({ ...group, collapsed: !shut }));
        };
        return (
          <section key={group.id} className="group">
            <button className="group-head" onClick={toggle} aria-expanded={!shut}>
              <span className={shut ? 'chev' : 'chev open'} aria-hidden>▸</span>
              <span className="group-name">{group.name}</span>
              <span className="muted">{left ? t('today.left', { count: left }) : '✓'}</span>
            </button>
            <Fold open={!shut}>{rows(xs)}</Fold>
          </section>
        );
      })}
    </>
  );
}
