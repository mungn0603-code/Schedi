import { useLayoutEffect, useRef, type ReactNode } from 'react';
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

const SHEET_CLOSE_MS = 240; // CSS sheet-down보다 조금 길게

// 어느 버튼으로 닫아도 같은 움직임이 되도록, 사라질 때 사본을 남겨 아래로 미끄러뜨린다 (ADR-0061)
export function Sheet({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    return () => {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const ghost = el.cloneNode(true) as HTMLElement;
      const scroll = el.querySelector('.sheet')?.scrollTop ?? 0;
      const texts = [...el.querySelectorAll('textarea')].map((x) => x.value); // 사본은 입력한 글을 따라오지 않는다
      // 개발 모드의 가짜 재실행에서는 원본이 그대로 남아 있으므로 건너뛴다
      queueMicrotask(() => {
        if (el.isConnected) return;
        ghost.classList.add('closing');
        ghost.inert = true;
        ghost.querySelectorAll('textarea').forEach((x, i) => (x.value = texts[i]));
        document.body.append(ghost);
        ghost.querySelector('.sheet')!.scrollTop = scroll;
        setTimeout(() => ghost.remove(), SHEET_CLOSE_MS);
      });
    };
  }, []);
  return (
    <div className="sheet-backdrop" ref={ref} onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog">
        {children}
      </div>
    </div>
  );
}

// 접었다 펴기: 높이가 부드럽게 변한다. 접힌 동안 안쪽은 누를 수 없다 (ADR-0061)
export function Fold({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div className={open ? 'fold open' : 'fold'} inert={!open}>
      <div>{children}</div>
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
