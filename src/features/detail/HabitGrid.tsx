import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { gridCells } from '../../domain/stats';
import type { HabitData } from '../../domain/types';
import { useStore } from '../../store';

const WEEKS = 20; // iPhone 폭에 한 줄로 들어가는 주 수 [가정]

// 격자형 진행 (ADR-0037): 칸 색 농도 = 그날(기간) 진행률. 놓침은 빨간 테두리, 건너뜀은 회색
export function HabitGrid({ hd, color }: { hd: HabitData; color: string }) {
  const { t } = useTranslation();
  const s = useStore();
  const cols = gridCells(hd, s.vacations, s.ctx, WEEKS);
  return (
    <>
      <div className="habit-grid" style={{ '--c': color } as CSSProperties} role="img" aria-label={t('detail.grid')}>
        {cols.flat().map((c) => (
          <span
            key={c.date}
            className={`g-cell ${c.status ? `s-${c.status}` : ''}`}
            style={{ '--r': c.frac } as CSSProperties}
            title={c.date}
          />
        ))}
      </div>
      <p className="hint grid-legend">
        <span className="g-cell s-completed" style={{ '--c': color, '--r': 1 } as CSSProperties} /> {t('detail.gridDone')}
        <span className="g-cell s-skipped" /> {t('detail.gridSkipped')}
        <span className="g-cell s-missed" /> {t('detail.gridMissed')}
      </p>
    </>
  );
}
