import { useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { addDays, dayOfWeek } from '../domain/date';

export function Ring({ value, size = 28, stroke = 3, color = 'currentColor', children }: {
  value: number;
  size?: number;
  stroke?: number;
  color?: string;
  children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <span className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--ring-track)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.min(1, Math.max(0, value)))}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      {children && <span className="ring-inner">{children}</span>}
    </span>
  );
}

export function Header({ title, onBack, left, right }: {
  title: ReactNode;
  onBack?: () => void;
  left?: ReactNode;
  right?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <header className="topbar">
      <div className="topbar-side">
        {onBack && (
          <button className="icon-btn" onClick={onBack} aria-label={t('common.back')}>
            ‹
          </button>
        )}
        {left}
      </div>
      <h1>{title}</h1>
      <div className="topbar-side right">{right}</div>
    </header>
  );
}

export function Sheet({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog">
        {children}
      </div>
    </div>
  );
}

export function Toggle({ label, checked, onChange }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="field row">
      <span>{label}</span>
      <input type="checkbox" className="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

// 포인터 드래그 정렬. iOS Safari는 HTML5 drag&drop을 터치에서 지원하지 않아 직접 구현
export function SortableList<T>({ items, keyOf, render, onReorder }: {
  items: T[];
  keyOf: (x: T) => string;
  render: (x: T) => ReactNode;
  onReorder: (items: T[]) => void;
}) {
  const [drag, setDrag] = useState<{ i: number; y0: number; dy: number; h: number } | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const target = drag ? Math.max(0, Math.min(items.length - 1, drag.i + Math.round(drag.dy / drag.h))) : -1;
  return (
    <ul className="sortable" ref={listRef}>
      {items.map((x, i) => (
        <li
          key={keyOf(x)}
          className={drag?.i === i ? 'dragging' : i === target ? 'drop-target' : ''}
          style={drag?.i === i ? { transform: `translateY(${drag.dy}px)` } : undefined}
        >
          <span
            className="handle"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              setDrag({ i, y0: e.clientY, dy: 0, h: e.currentTarget.parentElement!.offsetHeight });
            }}
            onPointerMove={(e) => drag && setDrag({ ...drag, dy: e.clientY - drag.y0 })}
            onPointerUp={() => {
              if (drag && target !== drag.i) {
                const next = [...items];
                next.splice(target, 0, ...next.splice(drag.i, 1));
                onReorder(next);
              }
              setDrag(null);
            }}
            onPointerCancel={() => setDrag(null)}
          >
            ≡
          </span>
          {render(x)}
        </li>
      ))}
    </ul>
  );
}

// 월 달력. 주 시작 요일 반영
export function MonthCalendar({ month, weekStartsOn, cell, onMonth }: {
  month: string; // YYYY-MM-01
  weekStartsOn: number;
  cell: (date: string) => ReactNode;
  onMonth: (month: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const first = month;
  const start = addDays(first, -((dayOfWeek(first) - weekStartsOn + 7) % 7));
  const days: string[] = [];
  for (let d = start; days.length < 42; d = addDays(d, 1)) days.push(d);
  const lastIn = days.findLastIndex((d) => d.slice(0, 7) === month.slice(0, 7));
  const weeks = days.slice(0, Math.ceil((lastIn + 1) / 7) * 7);
  const shift = (n: number) => {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(y, m - 1 + n, 1);
    onMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`);
  };
  const title = new Date(`${month}T00:00`).toLocaleDateString(i18n.language, { year: 'numeric', month: 'long' });
  return (
    <div className="calendar">
      <div className="calendar-head">
        <button className="icon-btn" onClick={() => shift(-1)} aria-label={t('common.prev')}>‹</button>
        <strong>{title}</strong>
        <button className="icon-btn" onClick={() => shift(1)} aria-label={t('common.next')}>›</button>
      </div>
      <div className="calendar-grid">
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <span key={i} className="dow">{t(`dow.${(weekStartsOn + i) % 7}`)}</span>
        ))}
        {weeks.map((d) => (
          <span key={d} className={d.slice(0, 7) === month.slice(0, 7) ? 'day' : 'day other'}>
            {cell(d)}
          </span>
        ))}
      </div>
    </div>
  );
}
