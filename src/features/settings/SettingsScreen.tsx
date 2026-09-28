import { format } from 'date-fns';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { COLORS } from '../../components/palette';
import { Header, Sheet, Toggle } from '../../components/ui';
import { deleteGroup, deleteHabit, deleteVacation, saveGroup, saveVacation, setArchived } from '../../db/actions';
import { exportData, importData } from '../../db/backup';
import { uid } from '../../db/db';
import { addDays } from '../../domain/date';
import type { RowChart, Settings, Vacation } from '../../domain/types';
import { disablePush, enablePush, pushSupported } from '../../push/push';
import { useStore } from '../../store';

const BACKUP_WARN_MS = 7 * 24 * 3600_000; // SPEC 6 [가정]

export function SettingsScreen() {
  const { t } = useTranslation();
  const s = useStore();
  const file = useRef<HTMLInputElement>(null);
  const [vac, setVac] = useState<Vacation | null>(null);
  const [msg, setMsg] = useState('');
  const st = s.settings;
  const set = (p: Partial<Settings>) => s.setSettings(p);

  const doExport = async () => {
    const now = Date.now();
    const blob = new Blob([JSON.stringify(await exportData(now))], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `habits-backup-${format(now, 'yyyy-MM-dd')}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    await set({ lastBackupAt: now });
  };

  const doImport = async (f: File) => {
    if (!confirm(t('settings.importConfirm'))) return;
    try {
      await s.run(async () => importData(JSON.parse(await f.text())));
      setMsg(t('settings.importDone'));
    } catch {
      setMsg(t('settings.importFail'));
    }
  };

  const stale = !st.lastBackupAt || s.now - st.lastBackupAt > BACKUP_WARN_MS;

  return (
    <>
      <Header title={t('settings.title')} />
      <main className="content form">
        <h2>{t('settings.general')}</h2>
        <label className="field row">
          <span>{t('settings.language')}</span>
          <select value={st.language} onChange={(e) => set({ language: e.target.value as Settings['language'] })}>
            <option value="ko">한국어</option>
            <option value="en">English</option>
          </select>
        </label>
        <label className="field row">
          <span>{t('settings.theme')}</span>
          <select value={st.theme} onChange={(e) => set({ theme: e.target.value as Settings['theme'] })}>
            {(['dark', 'light', 'system'] as const).map((x) => <option key={x} value={x}>{t(`settings.themes.${x}`)}</option>)}
          </select>
        </label>
        <div className="field">
          <span>{t('settings.accent')}</span>
          <div className="swatches">
            {Object.entries(COLORS).map(([k, c]) => (
              <button key={k} className={st.accentColor === k ? 'on' : ''} style={{ background: c }} onClick={() => set({ accentColor: k })} aria-label={k} />
            ))}
          </div>
        </div>
        <label className="field row">
          <span>{t('settings.dayStartsAt')}</span>
          <input type="time" value={st.dayStartsAt} onChange={(e) => e.target.value && set({ dayStartsAt: e.target.value })} />
        </label>
        <label className="field row">
          <span>{t('settings.weekStartsOn')}</span>
          <select value={st.weekStartsOn} onChange={(e) => set({ weekStartsOn: Number(e.target.value) })}>
            {[0, 1, 2, 3, 4, 5, 6].map((d) => <option key={d} value={d}>{t(`dowLong.${d}`)}</option>)}
          </select>
        </label>
        <label className="field row">
          <span>{t('settings.rowChart')}</span>
          <select value={st.rowChart} onChange={(e) => set({ rowChart: e.target.value as RowChart })}>
            {(['none', 'bar', 'grid', 'line'] as const).map((x) => <option key={x} value={x}>{t(`settings.charts.${x}`)}</option>)}
          </select>
        </label>

        <h2>{t('push.title')}</h2>
        {!pushSupported() ? (
          <p className="muted">{t('push.unsupported')}</p>
        ) : (
          <>
            <Toggle
              label={t('push.enable')}
              checked={!!st.pushDeviceId}
              onChange={async (on) => {
                setMsg('');
                try {
                  if (on) await set({ pushDeviceId: await enablePush() });
                  else {
                    if (st.pushDeviceId) await disablePush(st.pushDeviceId);
                    await set({ pushDeviceId: undefined });
                  }
                } catch {
                  setMsg(t('push.denied'));
                }
              }}
            />
            <p className="hint">{t('push.hint')}</p>
          </>
        )}

        <h2>{t('settings.groups')}</h2>
        <ul className="stat-list">
          {s.groups.map((g) => (
            <li key={g.id}>
              <span>{g.name}</span>
              <span className="inline">
                <button
                  className="text-btn"
                  aria-label={t('push.groupToggle')}
                  aria-pressed={g.notificationsEnabled}
                  onClick={() => s.run(() => saveGroup({ ...g, notificationsEnabled: !g.notificationsEnabled }))}
                >
                  {g.notificationsEnabled ? '🔔' : '🔕'}
                </button>
                <button className="text-btn" onClick={() => {
                  const name = prompt(t('settings.groupName'), g.name)?.trim();
                  if (name) s.run(() => saveGroup({ ...g, name }));
                }}>{t('settings.rename')}</button>
                <button className="text-btn danger" onClick={() => {
                  if (confirm(t('settings.groupDeleteConfirm', { name: g.name }))) s.run(() => deleteGroup(g.id));
                }}>{t('menu.delete')}</button>
              </span>
            </li>
          ))}
        </ul>
        <button className="btn" onClick={() => {
          const name = prompt(t('settings.groupName'))?.trim();
          if (name)
            s.run(() => saveGroup({ id: uid(), name, order: s.groups.length, collapsed: false, notificationsEnabled: true }));
        }}>{t('settings.addGroup')}</button>

        <h2>{t('settings.vacations')}</h2>
        <ul className="stat-list">
          {s.vacations.map((v) => (
            <li key={v.id} onClick={() => setVac(v)}>
              <span>{v.name || t('settings.vacation')}</span>
              <span className="muted">{v.start} ~ {v.end}</span>
            </li>
          ))}
        </ul>
        <button className="btn" onClick={() => setVac({ id: uid(), start: s.ctx.today, end: addDays(s.ctx.today, 6), habitIds: 'all' })}>
          {t('settings.addVacation')}
        </button>

        <h2>{t('settings.archived')}</h2>
        {!s.habits.some((h) => h.archived) && <p className="muted">{t('settings.noArchived')}</p>}
        <ul className="stat-list">
          {s.habits.filter((h) => h.archived).map((h) => (
            <li key={h.id}>
              <span>{h.icon} {h.name}</span>
              <span className="inline">
                <button className="text-btn" onClick={() => s.run(() => setArchived(h.id, false))}>{t('settings.restore')}</button>
                <button className="text-btn danger" onClick={() => {
                  if (confirm(t('menu.deleteConfirm', { name: h.name }))) s.run(() => deleteHabit(h.id));
                }}>{t('menu.delete')}</button>
              </span>
            </li>
          ))}
        </ul>

        <h2>{t('settings.data')}</h2>
        {stale && <p className="warn">{t(st.lastBackupAt ? 'settings.backupWarn' : 'settings.backupNever')}</p>}
        <p className="muted">
          {t('settings.lastBackup')}: {st.lastBackupAt ? format(st.lastBackupAt, 'yyyy-MM-dd HH:mm') : t('settings.never')}
        </p>
        <div className="inline">
          <button className="btn" onClick={doExport}>{t('settings.export')}</button>
          <button className="btn" onClick={() => file.current?.click()}>{t('settings.import')}</button>
        </div>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) doImport(f);
        }} />
        {msg && <p className="muted">{msg}</p>}

        <h2>{t('achievements.title')}</h2>
        {!s.achievements.length && <p className="muted">{t('achievements.none')}</p>}
        <ul className="stat-list">
          {[...s.achievements].sort((a, b) => b.achievedAt - a.achievedAt).map((a) => {
            const h = s.byId.get(a.habitId)?.habit;
            return (
              <li key={a.id}>
                <span>🏅 {h?.icon} {h?.name}</span>
                <b>{t('achievements.days', { n: a.milestone })}</b>
              </li>
            );
          })}
        </ul>
      </main>
      {vac && <VacationEditor vac={vac} onClose={() => setVac(null)} />}
    </>
  );
}


// SPEC 4.10
function VacationEditor({ vac, onClose }: { vac: Vacation; onClose: () => void }) {
  const { t } = useTranslation();
  const s = useStore();
  const [v, setV] = useState(vac);
  const exists = s.vacations.some((x) => x.id === vac.id);
  const ids = v.habitIds === 'all' ? [] : v.habitIds;
  return (
    <Sheet onClose={onClose}>
      <div className="form">
        <label className="field"><span>{t('settings.vacationName')}</span><input value={v.name ?? ''} onChange={(e) => setV({ ...v, name: e.target.value || undefined })} /></label>
        <div className="field inline">
          <label><span>{t('editor.startsOn')}</span><input type="date" value={v.start} onChange={(e) => e.target.value && setV({ ...v, start: e.target.value })} /></label>
          <label><span>{t('editor.endsOn')}</span><input type="date" value={v.end} onChange={(e) => e.target.value && setV({ ...v, end: e.target.value })} /></label>
        </div>
        <div className="day-chips">
          <button className={v.habitIds === 'all' ? 'chip on' : 'chip'} onClick={() => setV({ ...v, habitIds: 'all' })}>{t('stats.all')}</button>
          {s.habits.filter((h) => !h.archived).map((h) => {
            const on = ids.includes(h.id);
            return (
              <button key={h.id} className={on ? 'chip on' : 'chip'} onClick={() => {
                const next = on ? ids.filter((x) => x !== h.id) : [...ids, h.id];
                setV({ ...v, habitIds: next.length ? next : 'all' });
              }}>{h.icon} {h.name}</button>
            );
          })}
        </div>
        <div className="inline">
          {exists && (
            <button className="btn danger" onClick={async () => { onClose(); await s.run(() => deleteVacation(v.id)); }}>{t('menu.delete')}</button>
          )}
          <button className="btn primary" disabled={v.end < v.start} onClick={async () => { onClose(); await s.run(() => saveVacation(v)); }}>{t('common.save')}</button>
        </div>
      </div>
    </Sheet>
  );
}
