import { format } from 'date-fns';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ruleText } from '../../components/format';
import { Sheet } from '../../components/ui';
import { setMemo } from '../../db/actions';
import type { Period } from '../../domain/status';
import type { HabitData } from '../../domain/types';
import { useStore } from '../../store';

const md = (d: string) => d.slice(5).replace('-', '/');

// 일정 상세: 행 몸통을 누르면 메모·요약을 보고 고친다. 완료는 행 오른쪽 버튼으로만 (ADR-0034)
export function MemoSheet({ hd, period, onClose }: { hd: HabitData; period: Period; onClose: () => void }) {
  const { t } = useTranslation();
  const s = useStore();
  const { habit } = hd;
  const [memo, setText] = useState(habit.memo ?? '');
  const dirty = memo.trim() !== (habit.memo ?? '');
  const notes = hd.logs.filter((l) => l.note);
  const when =
    habit.type === 'todo'
      ? habit.startsOn === (habit.endsOn ?? habit.startsOn) ? md(habit.startsOn) : `${md(habit.startsOn)}~${md(habit.endsOn!)}`
      : [ruleText(t, period.plan.rule), habit.reminder.mode === 'custom' && habit.reminder.times[0], habit.endsOn && `~${md(habit.endsOn)}`]
          .filter(Boolean)
          .join(' · ');

  const save = async () => {
    if (dirty) await s.run(() => setMemo(habit.id, memo));
    onClose();
  };

  return (
    <Sheet onClose={save}>
      <div className="sheet-title">{habit.icon} {habit.name}</div>
      <p className="muted memo-when">
        {when} · {t(period.status === 'completed' ? 'memo.done' : 'memo.open')}
      </p>
      <textarea
        className="memo-input"
        rows={5}
        maxLength={1000}
        placeholder={t('memo.placeholder')}
        value={memo}
        onChange={(e) => setText(e.target.value)}
      />
      {notes.length > 0 && (
        <>
          <h3>{t('memo.notes')}</h3>
          <ul className="stat-list">
            {notes.map((l) => (
              <li key={l.id}>
                <span>{l.note}</span>
                <small className="muted">{format(l.timestamp, 'MM/dd')}</small>
              </li>
            ))}
          </ul>
        </>
      )}
      <button className="btn primary memo-save" onClick={save}>{dirty ? t('common.save') : t('common.ok')}</button>
    </Sheet>
  );
}
