import { format } from 'date-fns';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { COLORS } from '../../components/palette';
import { Header, Toggle } from '../../components/ui';
import { deleteHabit, setArchived } from '../../db/actions';
import { exportData, importData } from '../../db/backup';
import type { RowChart, Settings } from '../../domain/types';
import { disablePush, enablePush, pushSupported } from '../../push/push';
import { useStore } from '../../store';

const BACKUP_WARN_MS = 7 * 24 * 3600_000; // SPEC 6 [가정]

export function SettingsScreen() {
  const { t } = useTranslation();
  const s = useStore();
  const file = useRef<HTMLInputElement>(null);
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

      </main>
    </>
  );
}

