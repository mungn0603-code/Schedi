import { format } from 'date-fns';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { dueText, md, ruleText } from './format';
import { Fold, Sheet } from './ui';
import { postponeTodo, setMemo } from '../db/actions';
import { daysUntil } from '../domain/date';
import type { Period } from '../domain/status';
import { appendSteps, MAX_MEMO, memoLines, postponeOptions, toggleStep } from '../domain/steps';
import type { HabitData } from '../domain/types';
import { aiOf, breakDown, type AgentError } from '../services/gemini';
import { useStore } from '../store';

// 일정 상세: 행 몸통을 누르면 메모·요약을 보고 고친다. 완료는 행 오른쪽 버튼으로만 (ADR-0034)
// 메모의 "· " 줄은 누르면 끝낸 단계가 된다 (ADR-0057). 끝내지 못한 할 일은 마감일을 미룬다 (ADR-0058)
export function MemoSheet({ hd, period, onClose }: { hd: HabitData; period: Period; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const s = useStore();
  const { habit } = hd;
  const saved = habit.memo ?? '';
  const [memo, setText] = useState(saved);
  const [editing, setEditing] = useState(!saved);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [draft, setDraft] = useState<string[] | null>(null); // AI가 나눈 단계. 추가를 눌러야 메모에 들어간다
  const [postpone, setPostpone] = useState(false);
  const ai = aiOf(s.settings);
  const dirty = memo.trim() !== saved;
  const open = period.status !== 'completed' && period.status !== 'skipped';
  // 기록 메모 + 건너뛰기 사유 (ADR-0036)
  const notes = [
    ...hd.logs.filter((l) => l.note).map((l) => ({ key: l.id, text: l.note!, when: format(l.timestamp, 'MM/dd') })),
    ...hd.marks.filter((m) => m.note).map((m) => ({ key: m.date, text: `${t('menu.skip')}: ${m.note}`, when: m.date.slice(5).replace('-', '/') })),
  ];
  const isTodo = habit.type === 'todo';
  const end = habit.endsOn ?? habit.startsOn;
  const when = isTodo
    ? [habit.startsOn === end ? md(end) : `${md(habit.startsOn)}~${md(end)}`, dueText(t, habit)].filter(Boolean).join(' · ')
    : [ruleText(t, period.plan.rule), habit.reminder.mode === 'custom' && habit.reminder.times[0], habit.endsOn && `~${md(habit.endsOn)}`]
        .filter(Boolean)
        .join(' · ');
  const later = isTodo && open ? postponeOptions(end, s.ctx.today) : [];

  const write = (text: string) => {
    setText(text);
    return s.run(() => setMemo(habit.id, text));
  };
  const save = async () => {
    if (dirty) await s.run(() => setMemo(habit.id, memo));
    onClose();
  };
  const ask = async () => {
    if (!ai) return setMsg(t('ai.needKey'));
    setMsg('');
    setBusy(true);
    try {
      setDraft(await breakDown(ai, habit.name, memo, i18n.language));
    } catch (e) {
      setMsg(t(`ai.error.${typeof e === 'string' ? (e as AgentError) : 'failed'}`));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet onClose={save}>
      <div className="sheet-title">{habit.icon} {habit.name}</div>
      <p className="muted memo-when">
        {when} · {t(period.status === 'completed' ? 'memo.done' : 'memo.open')}
      </p>
      {editing ? (
        <textarea
          className="memo-input"
          rows={5}
          maxLength={MAX_MEMO}
          placeholder={t('memo.placeholder')}
          value={memo}
          onChange={(e) => setText(e.target.value)}
        />
      ) : (
        <div className="memo-view">
          {memoLines(memo).map((l, i) =>
            l.step ? (
              <button key={i} className={l.done ? 'memo-step done' : 'memo-step'} onClick={() => write(toggleStep(memo, i))} aria-pressed={l.done}>
                <i aria-hidden>{l.done && '✓'}</i>
                <span>{l.text}</span>
              </button>
            ) : (
              l.text && <p key={i}>{l.text}</p>
            ),
          )}
        </div>
      )}

      {draft && (
        <div className="card memo-draft">
          <ul>{draft.map((x) => <li key={x}>{x}</li>)}</ul>
          <div className="btn-row">
            <button className="btn primary" onClick={() => { write(appendSteps(memo, draft)); setDraft(null); setEditing(false); }}>{t('memo.add')}</button>
            <button className="btn" onClick={() => setDraft(null)}>{t('memo.cancel')}</button>
          </div>
        </div>
      )}
      <div className="memo-tools">
        {!editing && <button className="chip" onClick={() => setEditing(true)}>{t('menu.edit')}</button>}
        {open && !draft && <button className="chip" disabled={busy} onClick={ask}>{busy ? t('agent.working') : t('memo.breakDown')}</button>}
        {later.length > 0 && (
          <button className={postpone ? 'chip fold-btn open' : 'chip fold-btn'} aria-expanded={postpone} onClick={() => setPostpone(!postpone)}>
            {t('memo.postpone')} <span className="chev" aria-hidden>›</span>
          </button>
        )}
      </div>
      {/* 미루기 (ADR-0061): 펼쳐서 1~7일 뒤 가운데 하루를 고른다 */}
      <Fold open={postpone}>
        <div className="day-pick">
          {later.map((d) => {
            const date = new Date(`${d}T00:00`);
            return (
              <button key={d} onClick={async () => { await s.run(() => postponeTodo(habit.id, d)); onClose(); }} aria-label={t('memo.postponeTo', { date: md(d) })}>
                <small>{date.toLocaleDateString(i18n.language, { weekday: 'short' })}</small>
                <b>{date.getDate()}</b>
                <small>{t('memo.inDays', { n: daysUntil(s.ctx.today, d) })}</small>
              </button>
            );
          })}
        </div>
      </Fold>
      {msg && <p className="hint">{msg}</p>}

      {notes.length > 0 && (
        <>
          <h3>{t('memo.notes')}</h3>
          <ul className="stat-list">
            {notes.map((n) => (
              <li key={n.key}>
                <span>{n.text}</span>
                <small className="muted">{n.when}</small>
              </li>
            ))}
          </ul>
        </>
      )}
      <button className="btn primary memo-save" onClick={save}>{dirty ? t('common.save') : t('common.ok')}</button>
    </Sheet>
  );
}
