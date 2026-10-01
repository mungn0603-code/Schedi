import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { md, ruleText, unitLabel } from './format';
import { Sheet } from './ui';
import { applyChange } from '../db/actions';
import { backupStale, downloadBackup } from '../db/backup';
import { weekRecap, type Change, type RecapAi, type RecapHabit } from '../domain/recap';
import { useNav } from '../nav';
import { aiOf, recapWeek, type AgentError } from '../services/gemini';
import { useStore } from '../store';

// 바꿀 내용은 AI 문장이 아니라 코드가 만든다 (적용될 값과 같게)
function changeText(t: TFunction, c: Change, h: RecapHabit) {
  return [
    c.days && t('recap.days', { days: ruleText(t, c.days.length === 7 ? { kind: 'daily' } : { kind: 'weekdays', days: c.days }) }),
    c.time && t('recap.time', { time: c.time }),
    c.goal && t('recap.goal', { from: h.goal, to: c.goal, unit: unitLabel(t, { value: c.goal, unit: h.unit, interval: 'day' }) }),
  ]
    .filter(Boolean)
    .join(' · ');
}

// 주간 리캡 (ADR-0039): 지난주 루틴별 달성률·건너뜀(코드 계산) + AI 요약·변경 제안 [적용/무시]
export function RecapSheet({ onClose }: { onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const s = useStore();
  const nav = useNav();
  const recap = weekRecap(s.list, s.vacations, s.ctx);
  const ai = aiOf(s.settings);
  const [res, setRes] = useState<RecapAi | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [state, setState] = useState<Record<number, 'applied' | 'ignored'>>({});

  const ask = async () => {
    if (!ai) return;
    setMsg('');
    setBusy(true);
    try {
      setRes(await recapWeek(ai, recap, i18n.language));
      setState({});
    } catch (e) {
      setMsg(t(`ai.error.${typeof e === 'string' ? (e as AgentError) : 'failed'}`));
    } finally {
      setBusy(false);
    }
  };

  const apply = async (i: number) => {
    const sg = res!.suggestions[i];
    const hd = s.byId.get(sg.habitId);
    if (!hd) return;
    await s.run(() => applyChange(hd, sg.change, s.ctx.today));
    setState({ ...state, [i]: 'applied' });
  };

  // 한 주에 한 번 뜨는 김에 백업도 챙긴다. 데이터가 이 기기에만 있어서다 (ADR-0056)
  const backup = async () => {
    const now = Date.now();
    await downloadBackup(now);
    await s.setSettings({ lastBackupAt: now });
  };

  const byId = new Map(recap.habits.map((h) => [h.id, h]));
  return (
    <Sheet onClose={onClose}>
      <div className="sheet-title">{t('recap.title')} <span className="muted">· {md(recap.start)}~{md(recap.end)}</span></div>
      {!recap.habits.length && <p className="empty">{t('recap.empty')}</p>}
      <ul className="stat-list">
        {recap.habits.map((h) => {
          const skips = h.skipsByDow.flatMap((n, d) => (n ? [`${t(`dow.${d}`)} ${n}`] : [])).join(' · ');
          return (
            <li key={h.id}>
              <span>
                {h.name}
                {skips && <small className="agent-memo">{t('recap.skips', { list: skips })}{h.notes.length > 0 && ` (${h.notes.join(', ')})`}</small>}
              </span>
              <b>
                {h.rate === null ? '–' : `${Math.round(h.rate * 100)}%`} <small className="muted">{h.done}/{h.total}</small>
              </b>
            </li>
          );
        })}
      </ul>

      {recap.habits.length > 0 && (
        <>
          <button className="btn primary" disabled={!ai || busy} onClick={ask}>
            {busy ? t('agent.working') : res ? t('recap.again') : t('recap.ask')}
          </button>
          {!ai && (
            <p className="hint">
              {t('ai.needKey')}{' '}
              <button className="link-btn" onClick={() => { onClose(); nav.setTab('settings'); }}>{t('ai.goSettings')}</button>
            </p>
          )}
          {msg && <p className="hint">{msg}</p>}
        </>
      )}

      {res && (
        <>
          <div className="card recap-summary">{res.summary.map((l, i) => <p key={i}>{l}</p>)}</div>
          {!res.suggestions.length && <p className="muted">{t('recap.noSuggestions')}</p>}
          <ul className="stat-list">
            {res.suggestions.map((sg, i) => {
              const h = byId.get(sg.habitId)!;
              return (
                <li key={i} className="recap-suggestion">
                  <span>
                    <b>{h.name}</b>: {changeText(t, sg.change, h)}
                    <small className="agent-memo">{sg.reason}</small>
                  </span>
                  {state[i] ? (
                    <small className="muted">{t(`recap.${state[i]}`)}</small>
                  ) : (
                    <span className="inline">
                      <button className="text-btn" onClick={() => apply(i)}>{t('recap.apply')}</button>
                      <button className="text-btn muted" onClick={() => setState({ ...state, [i]: 'ignored' })}>{t('recap.ignore')}</button>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {backupStale(s.settings.lastBackupAt, s.now) && (
        <div className="card recap-backup">
          <p className="warn">{t(s.settings.lastBackupAt ? 'settings.backupWarn' : 'settings.backupNever')}</p>
          <button className="btn" onClick={backup}>{t('settings.export')}</button>
        </div>
      )}
      <button className="sheet-item" onClick={onClose}>{t('common.ok')}</button>
    </Sheet>
  );
}
