import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { COLORS, ICONS } from '../../components/palette';
import { Header, Toggle } from '../../components/ui';
import { saveHabit } from '../../db/actions';
import { uid } from '../../db/db';
import { planAt } from '../../domain/status';
import type { Goal, GoalInterval, GoalUnit, Habit, RepeatRule } from '../../domain/types';
import { useNav } from '../../nav';
import { aiOf, draftHabit, MAX_INPUT, type AgentError } from '../../services/gemini';
import { useStore } from '../../store';

const UNITS: GoalUnit[] = ['check', 'count', 'minutes', 'hours', 'custom'];
const INTERVALS: GoalInterval[] = ['day', 'week', 'month'];

export function EditorScreen({ habitId, routine }: { habitId?: string; routine?: boolean }) {
  const { t } = useTranslation();
  const s = useStore();
  const nav = useNav();
  const existing = habitId ? s.byId.get(habitId) : undefined;
  const plan = existing?.plans.length ? planAt(existing.plans, s.ctx.today) : undefined;

  const [h, setH] = useState<Habit>(
    () =>
      existing?.habit ?? {
        id: uid(),
        name: '',
        icon: ICONS[0],
        color: 'orange',
        type: routine ? 'good' : 'todo', // 루틴 페이지에서 열면 매일, 일정 페이지면 한 번 (ADR-0030)
        startsOn: s.ctx.today,
        streakEnabled: true,
        excludeFromDailyProgress: false,
        reminder: { enabled: false, mode: 'auto', times: [] },
        order: s.habits.length ? Math.max(...s.habits.map((x) => x.order)) + 1 : 0,
        archived: false,
        createdAt: s.now,
      },
  );
  const [goal, setGoal] = useState<Goal>(plan?.goal ?? { value: 1, unit: 'check', interval: 'day' });
  const [rule, setRule] = useState<RepeatRule>(plan?.rule ?? { kind: 'daily' });
  const [error, setError] = useState('');
  const ai = aiOf(s.settings);
  const [aiText, setAiText] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMsg, setAiMsg] = useState('');

  const set = (p: Partial<Habit>) => setH((x) => ({ ...x, ...p }));
  const isTodo = h.type === 'todo';
  // 반복: 한 번(할 일) 또는 반복 규칙. 유형 선택은 없앴다. 기존 나쁜 습관은 유형을 유지 (ADR-0026)
  const repeat = isTodo ? 'once' : rule.kind;
  const setRepeat = (k: 'once' | RepeatRule['kind']) => {
    if (k === 'once') return set({ type: 'todo', endsOn: h.startsOn, streakEnabled: false });
    setRule(k === 'daily' ? { kind: k } : { kind: k, days: [] });
    // 한 번짜리를 반복으로 바꾸면 오늘부터 (지난 날이 놓침으로 잡히지 않게)
    if (isTodo) set({ type: 'good', endsOn: undefined, streakEnabled: true, startsOn: h.startsOn < s.ctx.today ? s.ctx.today : h.startsOn });
  };
  const isTime = goal.unit === 'minutes' || goal.unit === 'hours';
  const days = rule.kind === 'daily' ? [] : rule.days;
  const toggleDay = (d: number) =>
    rule.kind !== 'daily' &&
    setRule({ ...rule, days: days.includes(d) ? days.filter((x) => x !== d) : [...days, d] });

  // AI A (ADR-0038): 문장 → 폼 채우기. 저장은 사용자가 [저장]을 눌러야 한다. 실패하면 폼을 건드리지 않는다
  const fill = async () => {
    if (!ai) return;
    setAiMsg('');
    setAiBusy(true);
    try {
      const d = await draftHabit(ai, aiText);
      set({
        type: 'good',
        name: d.name,
        endsOn: undefined,
        inSchedule: undefined,
        streakEnabled: true,
        startsOn: h.startsOn < s.ctx.today ? s.ctx.today : h.startsOn,
        reminder: d.time ? { enabled: true, mode: 'custom', times: [d.time] } : { enabled: false, mode: 'auto', times: [] },
      });
      setRule(d.days.length === 7 ? { kind: 'daily' } : { kind: 'weekdays', days: d.days });
      setGoal({ value: d.value, unit: d.unit, interval: 'day' });
      setAiMsg(t('ai.filled'));
    } catch (e) {
      setAiMsg(t(`ai.error.${typeof e === 'string' ? (e as AgentError) : 'failed'}`));
    } finally {
      setAiBusy(false);
    }
  };

  const save = async () => {
    if (!h.name.trim()) return setError(t('editor.errName'));
    // 할 일: 지정 날짜 1회 (ADR-0003)
    const g: Goal = isTodo ? { value: 1, unit: 'check', interval: 'day' } : { ...goal, value: goal.unit === 'check' && goal.interval === 'day' ? 1 : goal.value };
    const r: RepeatRule = isTodo ? { kind: 'daily' } : rule;
    if (!(g.value > 0)) return setError(t('editor.errGoal'));
    if (r.kind !== 'daily' && !r.days.length) return setError(t('editor.errDays'));
    const habit: Habit = {
      ...h,
      name: h.name.trim(),
      endsOn: isTodo ? h.endsOn || h.startsOn : h.endsOn || undefined, // 할 일 마감일 (ADR-0015)
      timer: isTime ? (h.timer ?? { autoStopAtGoal: true, keepScreenOn: false }) : h.timer,
    };
    if (habit.endsOn && habit.endsOn < habit.startsOn) return setError(t('editor.errDates'));
    await s.run(() => saveHabit(habit, r, g, s.ctx.today));
    nav.back();
  };

  return (
    <>
      <Header
        title={existing ? t('editor.edit') : t('editor.new')}
        onBack={nav.back}
        right={<button className="text-btn" onClick={save}>{t('common.save')}</button>}
      />
      <main className="content form">
        {!existing && (
          <section className="card">
            <textarea rows={2} maxLength={MAX_INPUT} placeholder={t('ai.fillPlaceholder')} value={aiText} onChange={(e) => setAiText(e.target.value)} />
            <button className="btn" disabled={!ai || !aiText.trim() || aiBusy} onClick={fill}>
              {aiBusy ? t('agent.working') : t('ai.fill')}
            </button>
            {!ai && (
              <p className="hint">
                {t('ai.needKey')}{' '}
                <button className="link-btn" onClick={() => nav.setTab('settings')}>{t('ai.goSettings')}</button>
              </p>
            )}
            {aiMsg && <p className="hint">{aiMsg}</p>}
          </section>
        )}
        <label className="field">
          <span>{t('editor.name')}</span>
          <input value={h.name} onChange={(e) => set({ name: e.target.value })} autoFocus={!existing} />
        </label>

        <div className="field">
          <span>{t('editor.repeat')}</span>
          <select value={repeat} onChange={(e) => setRepeat(e.target.value as typeof repeat)}>
            {(['once', 'daily', 'weekdays', 'monthDays'] as const).map((k) => (
              <option key={k} value={k}>{t(`rule.${k}`)}</option>
            ))}
          </select>
          {rule.kind === 'weekdays' && !isTodo && (
            <div className="day-chips">
              {[0, 1, 2, 3, 4, 5, 6].map((i) => (s.ctx.weekStartsOn + i) % 7).map((d) => (
                <button key={d} className={days.includes(d) ? 'chip on' : 'chip'} onClick={() => toggleDay(d)}>
                  {t(`dow.${d}`)}
                </button>
              ))}
            </div>
          )}
          {rule.kind === 'monthDays' && !isTodo && (
            <div className="day-chips month">
              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                <button key={d} className={days.includes(d) ? 'chip on' : 'chip'} onClick={() => toggleDay(d)}>{d}</button>
              ))}
            </div>
          )}
          {existing && !isTodo && <small className="hint">{t('editor.planHint')}</small>}
        </div>

        <div className="field">
          <span>{t('editor.icon')}</span>
          <div className="icon-grid">
            {ICONS.map((i) => (
              <button key={i} className={h.icon === i ? 'on' : ''} onClick={() => set({ icon: i })}>{i}</button>
            ))}
          </div>
        </div>

        <div className="field">
          <span>{t('editor.color')}</span>
          <div className="swatches">
            {Object.entries(COLORS).map(([k, c]) => (
              <button
                key={k}
                className={h.color === k ? 'on' : ''}
                style={{ background: c }}
                onClick={() => set({ color: k })}
                aria-label={k}
              />
            ))}
          </div>
        </div>

        {!isTodo && (
          <>
            <div className="field">
              <span>{h.type === 'bad' ? t('editor.limit') : t('editor.goal')}</span>
              <div className="inline">
                {!(goal.unit === 'check' && goal.interval === 'day') && (
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="any"
                    value={goal.value}
                    onChange={(e) => setGoal({ ...goal, value: Number(e.target.value) })}
                  />
                )}
                <select value={goal.unit} onChange={(e) => setGoal({ ...goal, unit: e.target.value as GoalUnit })}>
                  {UNITS.map((u) => <option key={u} value={u}>{t(`unit.${u}`)}</option>)}
                </select>
                <select value={goal.interval} onChange={(e) => setGoal({ ...goal, interval: e.target.value as GoalInterval })}>
                  {INTERVALS.map((i) => <option key={i} value={i}>{t(`interval.${i}`)}</option>)}
                </select>
              </div>
              {goal.unit === 'custom' && (
                <input
                  placeholder={t('editor.customUnit')}
                  value={goal.customUnitLabel ?? ''}
                  onChange={(e) => setGoal({ ...goal, customUnitLabel: e.target.value })}
                />
              )}
            </div>

          </>
        )}

        <div className="field inline">
          <label>
            <span>{t('editor.startsOn')}</span>
            <input type="date" value={h.startsOn} onChange={(e) => e.target.value && set({ startsOn: e.target.value })} />
          </label>
          <label>
            <span>{isTodo ? t('editor.deadline') : t('editor.endsOn')}</span>
            <input
              type="date"
              value={h.endsOn ?? ''}
              onChange={(e) => {
                const endsOn = e.target.value || undefined;
                // 하루짜리 할 일은 마감일을 고르면 시작일이 따라간다. 시작일을 따로 고르면 기간 (ADR-0071)
                set(isTodo && endsOn && (h.endsOn ?? h.startsOn) === h.startsOn ? { startsOn: endsOn, endsOn } : { endsOn });
              }}
            />
          </label>
        </div>

        {isTodo && (
          <div className="field">
            <label className="field row">
              <span>{t('editor.dueTime')}</span>
              <input type="time" value={h.dueTime ?? ''} onChange={(e) => set({ dueTime: e.target.value || undefined })} />
            </label>
            {h.dueTime && (
              <div className="segmented">
                {([false, true] as const).map((m) => (
                  <button key={String(m)} className={!!h.meeting === m ? 'on' : ''} onClick={() => set({ meeting: m || undefined })}>
                    {t(m ? 'editor.meeting' : 'editor.dueKind')}
                  </button>
                ))}
              </div>
            )}
            <small className="hint">{t(!h.dueTime ? 'editor.dueHintNone' : h.meeting ? 'editor.dueHintMeeting' : 'editor.dueHintDeadline')}</small>
          </div>
        )}

        {!isTodo && (
          <>
            {s.groups.length > 0 && !h.inSchedule && (
              <label className="field row">
                <span>{t('editor.group')}</span>
                <select value={h.mainGroupId ?? ''} onChange={(e) => set({ mainGroupId: e.target.value || undefined })}>
                  <option value="">{t('editor.noGroup')}</option>
                  {s.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
              </label>
            )}
            <Toggle label={t('editor.inSchedule')} checked={!!h.inSchedule} onChange={(v) => set({ inSchedule: v || undefined })} />
            <small className="hint">{t('editor.inScheduleHint')}</small>
            <Toggle label={t('editor.streak')} checked={h.streakEnabled} onChange={(v) => set({ streakEnabled: v })} />
            <Toggle
              label={t('editor.excludeProgress')}
              checked={h.excludeFromDailyProgress}
              onChange={(v) => set({ excludeFromDailyProgress: v })}
            />
          </>
        )}

        {isTime && !isTodo && (
          <div className="field">
            <span>{t('timer.title')}</span>
            <label className="field row">
              <span>{t('timer.intervalAlert')}</span>
              <input
                type="number"
                min={0}
                inputMode="numeric"
                value={h.timer?.intervalAlertMinutes ?? ''}
                placeholder={t('timer.off')}
                onChange={(e) =>
                  set({ timer: { autoStopAtGoal: true, keepScreenOn: false, ...h.timer, intervalAlertMinutes: Number(e.target.value) || undefined } })
                }
              />
            </label>
            <Toggle
              label={t('timer.autoStop')}
              checked={h.timer?.autoStopAtGoal ?? true}
              onChange={(v) => set({ timer: { keepScreenOn: false, ...h.timer, autoStopAtGoal: v } })}
            />
            <Toggle
              label={t('timer.keepScreenOn')}
              checked={h.timer?.keepScreenOn ?? false}
              onChange={(v) => set({ timer: { autoStopAtGoal: true, ...h.timer, keepScreenOn: v } })}
            />
          </div>
        )}

        {h.type !== 'bad' && (
          <div className="field">
            <Toggle
              label={t('push.reminder')}
              checked={h.reminder.enabled}
              onChange={(v) => set({ reminder: { ...h.reminder, enabled: v, times: h.reminder.times.length ? h.reminder.times : ['09:00'] } })}
            />
            {h.reminder.enabled && (
              <>
                <div className="segmented">
                  {(['auto', 'custom'] as const).map((m) => (
                    <button key={m} className={h.reminder.mode === m ? 'on' : ''} onClick={() => set({ reminder: { ...h.reminder, mode: m } })}>
                      {t(`push.mode.${m}`)}
                    </button>
                  ))}
                </div>
                {h.reminder.mode === 'auto' ? (
                  <small className="hint">{t('push.autoHint')}</small>
                ) : (
                  <div className="inline">
                    {h.reminder.times.map((tm, i) => (
                      <span key={i} className="inline">
                        <input
                          type="time"
                          value={tm}
                          onChange={(e) => e.target.value && set({ reminder: { ...h.reminder, times: h.reminder.times.map((x, j) => (j === i ? e.target.value : x)) } })}
                        />
                        {h.reminder.times.length > 1 && (
                          <button className="text-btn danger" aria-label={t('menu.delete')} onClick={() => set({ reminder: { ...h.reminder, times: h.reminder.times.filter((_, j) => j !== i) } })}>✕</button>
                        )}
                      </span>
                    ))}
                    {h.reminder.times.length < 5 && (
                      <button className="text-btn" onClick={() => set({ reminder: { ...h.reminder, times: [...h.reminder.times, '21:00'] } })}>＋ {t('push.addTime')}</button>
                    )}
                  </div>
                )}
                {!s.settings.pushDeviceId && <small className="warn">{t('push.offHint')}</small>}
              </>
            )}
          </div>
        )}

        {existing && (
          <Toggle label={t('editor.archived')} checked={h.archived} onChange={(v) => set({ archived: v })} />
        )}

        {error && <p className="error">{error}</p>}
      </main>
    </>
  );
}
