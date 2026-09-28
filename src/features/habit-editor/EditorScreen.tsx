import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { COLORS, ICONS } from '../../components/palette';
import { Header, Toggle } from '../../components/ui';
import { saveHabit } from '../../db/actions';
import { uid } from '../../db/db';
import { CATALOG } from '../../domain/recommend';
import { planAt } from '../../domain/status';
import type { Goal, GoalInterval, GoalUnit, Habit, HabitType, RepeatRule } from '../../domain/types';
import { useNav } from '../../nav';
import { useStore } from '../../store';

const UNITS: GoalUnit[] = ['check', 'count', 'minutes', 'hours', 'custom'];
const INTERVALS: GoalInterval[] = ['day', 'week', 'month'];
const TYPES: HabitType[] = ['good', 'bad', 'todo'];

export function EditorScreen({ habitId, templateId }: { habitId?: string; templateId?: string }) {
  const { t } = useTranslation();
  const s = useStore();
  const nav = useNav();
  const existing = habitId ? s.byId.get(habitId) : undefined;
  const plan = existing?.plans.length ? planAt(existing.plans, s.ctx.today) : undefined;
  const tpl = templateId ? CATALOG.find((x) => x.id === templateId) : undefined;

  const [h, setH] = useState<Habit>(
    () =>
      existing?.habit ?? {
        id: uid(),
        name: tpl ? t(`templates.${tpl.id}`) : '',
        icon: tpl?.icon ?? ICONS[0],
        color: tpl?.color ?? 'orange',
        type: tpl?.type ?? 'good',
        templateId: tpl?.id,
        startsOn: s.ctx.today,
        secondaryGroupIds: [],
        streakEnabled: true,
        excludeFromDailyProgress: false,
        reminder: { enabled: false, mode: 'auto', times: [] },
        order: s.habits.length ? Math.max(...s.habits.map((x) => x.order)) + 1 : 0,
        archived: false,
        createdAt: s.now,
      },
  );
  const [goal, setGoal] = useState<Goal>(plan?.goal ?? tpl?.goal ?? { value: 1, unit: 'check', interval: 'day' });
  const [rule, setRule] = useState<RepeatRule>(plan?.rule ?? tpl?.rule ?? { kind: 'daily' });
  const [error, setError] = useState('');

  const set = (p: Partial<Habit>) => setH((x) => ({ ...x, ...p }));
  const isTodo = h.type === 'todo';
  const isTime = goal.unit === 'minutes' || goal.unit === 'hours';
  const days = rule.kind === 'daily' ? [] : rule.days;
  const toggleDay = (d: number) =>
    rule.kind !== 'daily' &&
    setRule({ ...rule, days: days.includes(d) ? days.filter((x) => x !== d) : [...days, d] });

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
      endsOn: isTodo ? h.startsOn : h.endsOn || undefined,
      secondaryGroupIds: h.secondaryGroupIds.filter((x) => x !== h.mainGroupId),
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
        <label className="field">
          <span>{t('editor.name')}</span>
          <input value={h.name} onChange={(e) => set({ name: e.target.value })} autoFocus={!existing} />
        </label>

        <div className="field">
          <span>{t('editor.type')}</span>
          <div className="segmented">
            {TYPES.map((x) => (
              <button key={x} className={h.type === x ? 'on' : ''} onClick={() => set({ type: x })}>
                {t(`type.${x}`)}
              </button>
            ))}
          </div>
          <small className="hint">{t(`typeHint.${h.type}`)}</small>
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

            <div className="field">
              <span>{t('editor.repeat')}</span>
              <select
                value={rule.kind}
                onChange={(e) => {
                  const k = e.target.value as RepeatRule['kind'];
                  setRule(k === 'daily' ? { kind: k } : { kind: k, days: [] });
                }}
              >
                {(['daily', 'weekdays', 'monthDays'] as const).map((k) => (
                  <option key={k} value={k}>{t(`rule.${k}`)}</option>
                ))}
              </select>
              {rule.kind === 'weekdays' && (
                <div className="day-chips">
                  {[0, 1, 2, 3, 4, 5, 6].map((i) => (s.ctx.weekStartsOn + i) % 7).map((d) => (
                    <button key={d} className={days.includes(d) ? 'chip on' : 'chip'} onClick={() => toggleDay(d)}>
                      {t(`dow.${d}`)}
                    </button>
                  ))}
                </div>
              )}
              {rule.kind === 'monthDays' && (
                <div className="day-chips month">
                  {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                    <button key={d} className={days.includes(d) ? 'chip on' : 'chip'} onClick={() => toggleDay(d)}>{d}</button>
                  ))}
                </div>
              )}
              {existing && <small className="hint">{t('editor.planHint')}</small>}
            </div>
          </>
        )}

        <div className="field inline">
          <label>
            <span>{isTodo ? t('editor.date') : t('editor.startsOn')}</span>
            <input type="date" value={h.startsOn} onChange={(e) => e.target.value && set({ startsOn: e.target.value })} />
          </label>
          {!isTodo && (
            <label>
              <span>{t('editor.endsOn')}</span>
              <input type="date" value={h.endsOn ?? ''} onChange={(e) => set({ endsOn: e.target.value || undefined })} />
            </label>
          )}
        </div>

        {s.groups.length > 0 && (
          <div className="field">
            <span>{t('editor.mainGroup')}</span>
            <select value={h.mainGroupId ?? ''} onChange={(e) => set({ mainGroupId: e.target.value || undefined })}>
              <option value="">{t('editor.noGroup')}</option>
              {s.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
            <span>{t('editor.secondaryGroups')}</span>
            <div className="day-chips">
              {s.groups.filter((g) => g.id !== h.mainGroupId).map((g) => {
                const on = h.secondaryGroupIds.includes(g.id);
                return (
                  <button
                    key={g.id}
                    className={on ? 'chip on' : 'chip'}
                    onClick={() =>
                      set({ secondaryGroupIds: on ? h.secondaryGroupIds.filter((x) => x !== g.id) : [...h.secondaryGroupIds, g.id] })
                    }
                  >
                    {g.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <Toggle label={t('editor.streak')} checked={h.streakEnabled} onChange={(v) => set({ streakEnabled: v })} />
        <Toggle
          label={t('editor.excludeProgress')}
          checked={h.excludeFromDailyProgress}
          onChange={(v) => set({ excludeFromDailyProgress: v })}
        />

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
