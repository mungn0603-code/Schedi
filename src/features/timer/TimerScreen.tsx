import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { fmtDuration, fmtNum, unitLabel } from '../../components/format';
import { colorOf } from '../../components/palette';
import { Header, Ring, Toggle } from '../../components/ui';
import { markAlerted, pauseTimer, saveHabit, startTimer, stopTimer } from '../../db/actions';
import { periodAt, planAt } from '../../domain/status';
import { autoStopValue, elapsedMs, intervalAlertDue, msToUnit } from '../../domain/timer';
import { useNav } from '../../nav';
import { useStore } from '../../store';

function beep() {
  navigator.vibrate?.(200);
  try {
    const ac = new AudioContext();
    const o = ac.createOscillator();
    o.frequency.value = 880;
    o.connect(ac.destination);
    o.start();
    o.stop(ac.currentTime + 0.25);
  } catch {
    /* 소리 불가 환경 */
  }
}

// SPEC 4.9, 5.5
export function TimerScreen({ habitId }: { habitId: string }) {
  const { t } = useTranslation();
  const s = useStore();
  const nav = useNav();
  const [now, setNow] = useState(() => Date.now());
  const busy = useRef(false);
  const hd = s.byId.get(habitId);
  const timer = s.timers.find((x) => x.habitId === habitId);
  const running = !!timer?.startedAt;
  const opts = hd?.habit.timer ?? { autoStopAtGoal: true, keepScreenOn: false };

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [running]);

  // 화면 켜짐 유지: Screen Wake Lock API
  useEffect(() => {
    if (!running || !opts.keepScreenOn || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | undefined;
    const acquire = () => navigator.wakeLock.request('screen').then((l) => (lock = l)).catch(() => {});
    acquire();
    const onVis = () => document.visibilityState === 'visible' && acquire();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      lock?.release();
    };
  }, [running, opts.keepScreenOn]);

  const period = hd ? periodAt(hd, s.vacations, s.ctx, s.ctx.today) : null;
  const goal = hd?.plans.length ? planAt(hd.plans, s.ctx.today).goal : null;

  useEffect(() => {
    if (!timer?.startedAt || !goal || busy.current) return;
    const remaining = goal.value - (period?.sum ?? 0);
    const v = opts.autoStopAtGoal ? autoStopValue(timer, now, remaining, goal.unit) : null;
    if (v !== null) {
      busy.current = true;
      beep();
      s.run(() => stopTimer(timer, now, goal, v)).finally(() => (busy.current = false));
    } else if (opts.intervalAlertMinutes && intervalAlertDue(timer, now, opts.intervalAlertMinutes)) {
      busy.current = true;
      beep();
      s.run(() => markAlerted(timer, now)).finally(() => (busy.current = false));
    }
  }, [now, timer, goal, period?.sum, opts.autoStopAtGoal, opts.intervalAlertMinutes, s]);

  if (!hd || !goal) return null;
  const ms = timer ? elapsedMs(timer, now) : 0;
  const u = unitLabel(t, goal);
  const logged = period?.sum ?? 0;
  const setOpt = (p: Partial<typeof opts>) =>
    s.run(() => saveHabit({ ...hd.habit, timer: { ...opts, ...p } }, planAt(hd.plans, s.ctx.today).rule, goal, s.ctx.today));

  return (
    <>
      <Header title={`${hd.habit.icon} ${hd.habit.name}`} onBack={nav.back} />
      <main className="content timer">
        <Ring value={(logged + msToUnit(ms, goal.unit)) / goal.value} size={240} stroke={10} color={colorOf(hd.habit.color)}>
          <span className="timer-time">{fmtDuration(ms)}</span>
        </Ring>
        <p className="muted">
          {fmtNum(logged)}{u} / {fmtNum(goal.value)}{u}
        </p>
        <div className="inline center">
          {running ? (
            <button className="btn" onClick={() => s.run(() => pauseTimer(timer!, Date.now()))}>{t('timer.pause')}</button>
          ) : (
            <button className="btn primary" onClick={() => s.run(() => startTimer(habitId, Date.now()))}>
              {timer ? t('timer.resume') : t('timer.start')}
            </button>
          )}
          {timer && (
            <button
              className="btn"
              onClick={async () => {
                await s.run(() => stopTimer(timer, Date.now(), goal));
                nav.back();
              }}
            >
              {t('timer.stop')}
            </button>
          )}
        </div>
        <div className="form">
          <label className="field row">
            <span>{t('timer.intervalAlert')}</span>
            <input
              type="number"
              min={0}
              inputMode="numeric"
              placeholder={t('timer.off')}
              value={opts.intervalAlertMinutes ?? ''}
              onChange={(e) => setOpt({ intervalAlertMinutes: Number(e.target.value) || undefined })}
            />
          </label>
          <Toggle label={t('timer.autoStop')} checked={opts.autoStopAtGoal} onChange={(v) => setOpt({ autoStopAtGoal: v })} />
          <Toggle label={t('timer.keepScreenOn')} checked={opts.keepScreenOn} onChange={(v) => setOpt({ keepScreenOn: v })} />
          <p className="hint">{t('timer.foregroundOnly')}</p>
        </div>
      </main>
    </>
  );
}
