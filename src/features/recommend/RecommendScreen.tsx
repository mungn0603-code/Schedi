import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DEV_KEY, suggestRoutines, type AgentError } from '../../services/gemini';
import { Header } from '../../components/ui';
import { saveHabit } from '../../db/actions';
import { uid } from '../../db/db';
import { addDays } from '../../domain/date';
import { lastLogDate } from '../../domain/status';
import { CATALOG, cleanSuggestions, MAX_SUGGESTIONS, type Suggestion } from '../../domain/recommend';
import { useStore } from '../../store';

const RECENT_DAYS = 28;
const MAX_RECENT = 40;

// 루틴 추천 (ADR-0032): AI 추천을 규칙으로 걸러 한 번 눌러 루틴으로 추가. 키가 없으면 내장 목록
export function RecommendScreen() {
  const { t } = useTranslation();
  const s = useStore();
  const key = s.settings.geminiApiKey || DEV_KEY;
  const [items, setItems] = useState<Suggestion[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const active = s.list.filter((hd) => !hd.habit.archived);
  const routines = active.filter((hd) => hd.habit.type !== 'todo' && !hd.habit.inSchedule).map((hd) => hd.habit.name);
  const names = active.map((hd) => hd.habit.name);
  const from = addDays(s.ctx.today, -RECENT_DAYS);
  const recent = active
    .filter((hd) => hd.habit.type === 'todo' && (lastLogDate(hd, s.ctx.dayStartsAt) ?? '') >= from)
    .map((hd) => hd.habit.name)
    .slice(-MAX_RECENT);

  // 키가 없을 때: 내장 목록 중 아직 없는 좋은 습관
  const catalog = cleanSuggestions(
    CATALOG.filter((x) => x.type === 'good' && x.goal.interval === 'day').map((x) => ({
      name: t(`templates.${x.id}`),
      icon: x.icon,
      days: x.rule?.kind === 'weekdays' ? x.rule.days : undefined,
      unit: x.goal.unit === 'hours' ? 'minutes' : x.goal.unit,
      value: x.goal.unit === 'hours' ? x.goal.value * 60 : x.goal.value,
    })),
    names,
  );
  const shown = (items ?? catalog).filter((x) => !names.some((n) => n.trim().toLowerCase() === x.name.toLowerCase()));

  const ask = async () => {
    if (!key) return;
    setBusy(true);
    setMsg('');
    try {
      setItems(cleanSuggestions(await suggestRoutines(key, routines, recent), names));
    } catch (e) {
      setMsg(t(`agent.error.${e as AgentError}`));
    } finally {
      setBusy(false);
    }
  };

  const add = (x: Suggestion) =>
    s.run(() =>
      saveHabit(
        {
          id: uid(),
          name: x.name,
          icon: x.icon,
          color: 'green',
          type: 'good',
          startsOn: s.ctx.today,
          secondaryGroupIds: [],
          streakEnabled: true,
          excludeFromDailyProgress: false,
          reminder: { enabled: false, mode: 'auto', times: [] },
          order: s.habits.length ? Math.max(...s.habits.map((h) => h.order)) + 1 : 0,
          archived: false,
          createdAt: s.now,
        },
        x.days.length === 7 ? { kind: 'daily' } : { kind: 'weekdays', days: x.days },
        x.goal,
        s.ctx.today,
      ),
    );

  const daysText = (ds: number[]) => (ds.length === 7 ? t('rule.daily') : ds.map((d) => t(`dow.${d}`)).join('·'));
  const goalText = (x: Suggestion) => (x.goal.unit === 'check' ? '' : ` · ${x.goal.value}${t(`unitShort.${x.goal.unit}`)}`);

  return (
    <>
      <Header title={t('recommend.title')} />
      <main className="content">
        <section className="card big-card">
          <p className="muted">{t('recommend.aiHint', { n: MAX_SUGGESTIONS })}</p>
          {key ? (
            <button className="btn primary" disabled={busy} onClick={ask}>
              {busy ? t('agent.working') : items ? t('recommend.again') : t('recommend.ask')}
            </button>
          ) : (
            <p className="hint">{t('recommend.noKey')}</p>
          )}
          {msg && <p className="hint">{msg}</p>}
        </section>
        {!shown.length && <p className="empty">{t('recommend.allAdded')}</p>}
        <ul className="suggest-list">
          {shown.map((x) => (
            <li key={x.name}>
              <span className="suggest-icon">{x.icon}</span>
              <div className="suggest-text">
                <b>{x.name}</b>
                <small>{daysText(x.days)}{goalText(x)}</small>
                {x.reason && <small className="reason">{x.reason}</small>}
              </div>
              <button className="btn primary" onClick={() => add(x)}>{t('recommend.add')}</button>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
