import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Sheet } from '../../components/ui';
import { addVacation } from '../../db/actions';
import { aiOf, draftVacation, MAX_INPUT, type AgentError } from '../../services/gemini';
import { useStore } from '../../store';

// 휴가 추가 (ADR-0042): 문장을 쓰면 AI가 기간을 채우고, 사람은 확인 후 저장만
export function VacationSheet({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const s = useStore();
  const ai = aiOf(s.settings);
  const [text, setText] = useState('');
  const [vac, setVac] = useState({ start: '', end: '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const fill = async () => {
    if (!ai) return;
    setMsg('');
    setBusy(true);
    try {
      setVac(await draftVacation(ai, text, s.ctx.today, s.ctx.weekStartsOn));
      setMsg(t('settings.vacationFilled'));
    } catch (e) {
      setMsg(t(`ai.error.${typeof e === 'string' ? (e as AgentError) : 'failed'}`));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet onClose={onClose}>
      <div className="sheet-title">{t('settings.vacationNew')}</div>
      <div className="form">
        {ai ? (
          <div className="field">
            <textarea rows={2} maxLength={MAX_INPUT} placeholder={t('settings.vacationPlaceholder')} value={text} onChange={(e) => setText(e.target.value)} />
            <button className="btn" disabled={!text.trim() || busy} onClick={fill}>
              {busy ? t('agent.working') : t('ai.fill')}
            </button>
          </div>
        ) : (
          <p className="hint">{t('ai.needKey')}</p>
        )}
        {msg && <p className="hint">{msg}</p>}
        <div className="inline">
          <label>
            <span>{t('settings.vacationStart')}</span>
            <input type="date" value={vac.start} onChange={(e) => setVac({ ...vac, start: e.target.value })} />
          </label>
          <label>
            <span>{t('settings.vacationEnd')}</span>
            <input type="date" value={vac.end} min={vac.start} onChange={(e) => setVac({ ...vac, end: e.target.value })} />
          </label>
        </div>
        <div className="btn-row">
          <button
            className="btn primary"
            disabled={!vac.start || !vac.end || vac.end < vac.start}
            onClick={async () => {
              await s.run(() => addVacation(vac.start, vac.end));
              onClose();
            }}
          >
            {t('common.save')}
          </button>
          <button className="btn" onClick={onClose}>{t('groupAi.cancel')}</button>
        </div>
      </div>
    </Sheet>
  );
}
