import { format } from 'date-fns';
import { useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { fmtNum, unitLabel } from '../../components/format';
import { colorOf } from '../../components/palette';
import { Header, MonthCalendar, Sheet } from '../../components/ui';
import { deleteHabit, deleteLog, duplicateHabit, updateLog } from '../../db/actions';
import { periodAt, periods, bestStreak, streak, successRate } from '../../domain/status';
import type { Log } from '../../domain/types';
import { useNav } from '../../nav';
import { useStore } from '../../store';
import { HabitGrid } from './HabitGrid';

export function DetailScreen({ habitId }: { habitId: string }) {
  const { t } = useTranslation();
  const s = useStore();
  const nav = useNav();
  const [month, setMonth] = useState(`${s.ctx.today.slice(0, 7)}-01`);
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState<Log | null>(null);
  const hd = s.byId.get(habitId);
  if (!hd?.plans.length) return null;
  const { habit } = hd;
  const color = colorOf(habit.color);
  const ps = periods(hd, s.vacations, s.ctx);
  const rate = successRate(ps);
  const cur = ps.at(-1)?.plan.goal ?? hd.plans[0].goal;
  const u = unitLabel(t, cur);
  const total = hd.logs.reduce((a, l) => a + l.value, 0);

  return (
    <>
      <Header
        title={`${habit.icon} ${habit.name}`}
        onBack={nav.back}
        right={<button className="icon-btn" onClick={() => setMenu(true)} aria-label={t('common.more')}>⋯</button>}
      />
      <main className="content">
        <div className="stat-grid">
          {habit.streakEnabled && (
            <>
              <div className="stat"><b>🔥 {streak(ps)}</b><span>{t('detail.streak')}</span></div>
              <div className="stat"><b>{bestStreak(ps)}</b><span>{t('detail.best')}</span></div>
            </>
          )}
          <div className="stat"><b>{rate === null ? '–' : `${Math.round(rate * 100)}%`}</b><span>{t('detail.success')}</span></div>
          <div className="stat"><b>{fmtNum(total)}{u}</b><span>{t('detail.total')}</span></div>
        </div>

        <MonthCalendar
          month={month}
          weekStartsOn={s.ctx.weekStartsOn}
          onMonth={setMonth}
          cell={(d) => {
            const p = d <= s.ctx.today ? periodAt(hd, s.vacations, s.ctx, d) : null;
            return <span className={`cal-day ${p ? `s-${p.status}` : ''}`} style={{ '--c': color } as CSSProperties}>{Number(d.slice(8))}</span>;
          }}
        />

        <h2>{t('detail.grid')}</h2>
        <HabitGrid hd={hd} color={color} />

        <h2>{t('detail.logs')}</h2>
        {!hd.logs.length && <p className="empty">{t('detail.noLogs')}</p>}
        <ul className="log-list">
          {[...hd.logs].reverse().map((l) => (
            <li key={l.id} onClick={() => setEditing(l)}>
              <span>{format(l.timestamp, 'yyyy-MM-dd HH:mm')}</span>
              <b>{l.value ? `${l.value > 0 ? '+' : ''}${fmtNum(l.value)}${u}` : ''}</b>
              {l.note && <em>{l.note}</em>}
            </li>
          ))}
        </ul>

        {/* 건너뛰기 사유 (ADR-0036) */}
        {hd.marks.some((m) => m.note) && (
          <>
            <h2>{t('detail.skipNotes')}</h2>
            <ul className="log-list">
              {hd.marks.filter((m) => m.note).sort((a, b) => b.date.localeCompare(a.date)).map((m) => (
                <li key={m.date}>
                  <span>{m.date}</span>
                  <em>{m.note}</em>
                </li>
              ))}
            </ul>
          </>
        )}
      </main>

      {menu && (
        <Sheet onClose={() => setMenu(false)}>
          <button className="sheet-item" onClick={() => { setMenu(false); nav.go({ name: 'edit', habitId }); }}>{t('menu.edit')}</button>
          <button className="sheet-item" onClick={async () => { setMenu(false); await s.run(() => duplicateHabit(habitId, t('menu.copySuffix'))); }}>{t('menu.duplicate')}</button>
          <button
            className="sheet-item danger"
            onClick={async () => {
              setMenu(false);
              if (!confirm(t('menu.deleteConfirm', { name: habit.name }))) return;
              nav.back();
              await s.run(() => deleteHabit(habitId));
            }}
          >
            {t('menu.delete')}
          </button>
        </Sheet>
      )}
      {editing && <LogEditor log={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function LogEditor({ log, onClose }: { log: Log; onClose: () => void }) {
  const { t } = useTranslation();
  const s = useStore();
  const [when, setWhen] = useState(format(log.timestamp, "yyyy-MM-dd'T'HH:mm"));
  const [value, setValue] = useState(String(log.value));
  const [note, setNote] = useState(log.note ?? '');
  return (
    <Sheet onClose={onClose}>
      <div className="form">
        <label className="field"><span>{t('detail.time')}</span><input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /></label>
        <label className="field"><span>{t('detail.value')}</span><input type="number" inputMode="decimal" step="any" value={value} onChange={(e) => setValue(e.target.value)} /></label>
        <label className="field"><span>{t('menu.note')}</span><input value={note} onChange={(e) => setNote(e.target.value)} /></label>
        <div className="inline">
          <button
            className="btn danger"
            onClick={async () => {
              if (!confirm(t('detail.deleteLog'))) return;
              onClose();
              await s.run(() => deleteLog(log.id));
            }}
          >
            {t('menu.delete')}
          </button>
          <button
            className="btn primary"
            onClick={async () => {
              const ts = new Date(when).getTime();
              if (Number.isNaN(ts)) return;
              onClose();
              await s.run(() => updateLog({ ...log, timestamp: ts, value: Number(value) || 0, note: note.trim() || undefined }));
            }}
          >
            {t('common.save')}
          </button>
        </div>
      </div>
    </Sheet>
  );
}
