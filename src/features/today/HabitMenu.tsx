import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Sheet } from '../../components/ui';
import { addLog, deleteHabit, deleteLogs, duplicateHabit, putHabit, resetHabitHistory, setArchived, setMark } from '../../db/actions';
import { logicalDate, timestampFor } from '../../domain/date';
import { chatGptUrl, CLAUDE_URL, startPrompt } from '../../domain/launch';
import { sameNameRoutine, toRoutine } from '../../domain/routine';
import type { Period } from '../../domain/status';
import type { HabitData } from '../../domain/types';
import { useNav } from '../../nav';
import { useStore } from '../../store';

type Item = { icon: string; label: string; run: () => void; danger?: boolean };

// 길게 누르기 메뉴 (SPEC 5.1): 3열 격자 + 목록
export function HabitMenu({ hd, period, date, onClose }: { hd: HabitData; period: Period; date: string; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const s = useStore();
  const nav = useNav();
  const [more, setMore] = useState(false);
  const [launch, setLaunch] = useState(false);
  const [copied, setCopied] = useState(false);
  const { habit } = hd;
  const id = habit.id;
  const mark = hd.marks.find((m) => m.date === date)?.mark;
  // 할 일의 초기화는 어느 날 기록이든 전부 (ADR-0015)
  const dayLogs = hd.habit.type === 'todo' ? hd.logs : hd.logs.filter((l) => logicalDate(l.timestamp, s.ctx.dayStartsAt) === date);
  const ts = timestampFor(date, s.ctx.dayStartsAt, s.ctx.today, s.now);
  const future = date > s.ctx.today;
  const goal = period.plan.goal;

  const act = (fn: () => Promise<unknown>) => async () => {
    onClose();
    await s.run(fn);
  };
  const go = (fn: () => void) => () => {
    onClose();
    fn();
  };

  const grid: Item[] = [];
  if (!future) {
    grid.push(
      { icon: '⏭', label: mark === 'skipped' ? t('menu.unskip') : t('menu.skip'), run: act(() => setMark(id, date, mark === 'skipped' ? null : 'skipped')) },
      { icon: '✕', label: mark === 'failed' ? t('menu.unfail') : t('menu.fail'), run: act(() => setMark(id, date, mark === 'failed' ? null : 'failed')) },
    );
    // 완료: 목표까지 남은 양을 한 번에 기록. 나쁜 습관은 기간이 끝나야 완료라 제외
    if (habit.type !== 'bad' && period.status !== 'completed')
      grid.push({ icon: '✓', label: t('menu.complete'), run: act(() => addLog(id, ts, goal.value - period.sum)) });
    // 초기화: 이 날의 기록과 표시만 지움
    if (dayLogs.length || mark)
      grid.push({
        icon: '↺',
        label: t('menu.resetDay'),
        run: act(async () => {
          await deleteLogs(dayLogs.map((l) => l.id));
          await setMark(id, date, null);
        }),
      });
  }
  // 착수: 할 일 정보로 LLM 프롬프트를 만들어 복사·열기 (ADR-0024)
  if (habit.type === 'todo') grid.push({ icon: '🚀', label: t('launch.title'), run: () => setLaunch(true) });
  // 매일 반복: 다음 날부터 습관 목록으로 옮긴다 (ADR-0022)
  if (habit.type === 'todo')
    grid.push({
      icon: '🔁',
      label: t('menu.repeatDaily'),
      run: act(async () => {
        if (sameNameRoutine(s.list, habit)) alert(t('routine.duplicate', { name: habit.name }));
        else await putHabit(toRoutine(habit, s.ctx.today));
      }),
    });
  grid.push(
    { icon: '⧉', label: t('menu.duplicate'), run: act(() => duplicateHabit(id, t('menu.copySuffix'))) },
    {
      icon: '✎',
      label: t('menu.note'),
      run: act(async () => {
        const note = prompt(t('menu.note'))?.trim();
        if (note) await addLog(id, ts, 0, note);
      }),
    },
    {
      icon: '⌫',
      label: t('menu.resetHistory'),
      run: act(async () => {
        if (confirm(t('menu.resetHistoryConfirm', { name: habit.name }))) await resetHabitHistory(id);
      }),
    },
    { icon: '✐', label: t('menu.edit'), run: go(() => nav.go({ name: 'edit', habitId: id })) },
    { icon: '▤', label: t('menu.archive'), run: act(() => setArchived(id, true)) },
    {
      icon: '🗑',
      label: t('menu.delete'),
      danger: true,
      run: act(async () => {
        if (confirm(t('menu.deleteConfirm', { name: habit.name }))) await deleteHabit(id);
      }),
    },
  );

  const title =
    date === s.ctx.today
      ? t('today.title')
      : new Date(`${date}T00:00`).toLocaleDateString(i18n.language, { month: 'short', day: 'numeric', weekday: 'short' });

  if (launch) {
    const notes = hd.logs.map((l) => l.note).filter(Boolean).join(' / ');
    const prompt = startPrompt(
      [[t('launch.task'), habit.name], [t('launch.due'), habit.endsOn], [t('launch.memo'), notes]],
      t('launch.request'),
    );
    // iOS는 누른 직후(사용자 동작 안)에만 복사·새 창을 허용해서 await 없이 부른다
    const copy = () => {
      navigator.clipboard?.writeText(prompt).then(() => setCopied(true), () => setCopied(false));
    };
    const open = (url: string) => () => {
      copy();
      window.open(url, '_blank', 'noopener');
    };
    return (
      <Sheet onClose={onClose}>
        <div className="sheet-title">🚀 {habit.name}</div>
        <pre className="launch-prompt">{prompt}</pre>
        <button className="btn primary" onClick={copy}>{copied ? t('launch.copied') : t('launch.copy')}</button>
        <button className="sheet-item" onClick={open(chatGptUrl(prompt))}>{t('launch.openChatGpt')}</button>
        <button className="sheet-item" onClick={open(CLAUDE_URL)}>{t('launch.openClaude')}</button>
        <p className="hint">{t('launch.hint')}</p>
      </Sheet>
    );
  }

  return (
    <Sheet onClose={onClose}>
      <div className="sheet-title">{habit.icon} {habit.name} <span className="muted">· {title}</span></div>
      {period.status === 'pending' && !mark && !future && <p className="hint">{t('menu.skipHint')}</p>}
      <div className="menu-grid">
        {grid.map((x) => (
          <button key={x.label} className={x.danger ? 'danger' : ''} onClick={x.run}>
            <span className="menu-icon" aria-hidden>{x.icon}</span>
            <span>{x.label}</span>
          </button>
        ))}
      </div>
      <button className="sheet-item" onClick={go(() => nav.go({ name: 'detail', habitId: id }))}>📈 {t('menu.stats')}</button>
      <button className="sheet-item" onClick={() => setMore(!more)} aria-expanded={more}>⋯ {t('menu.more')}</button>
      {more && (
        <button
          className="sheet-item"
          disabled={future}
          onClick={act(async () => {
            const v = Number(prompt(t('menu.enterValue'), ''));
            if (v) await addLog(id, ts, v);
          })}
        >
          {t('menu.enterValue')}
        </button>
      )}
    </Sheet>
  );
}
