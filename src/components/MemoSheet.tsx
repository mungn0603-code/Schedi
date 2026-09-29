import { format } from 'date-fns';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { md, ruleText } from './format';
import { Sheet } from './ui';
import { setMemo } from '../db/actions';
import type { Period } from '../domain/status';
import type { HabitData } from '../domain/types';
import { useStore } from '../store';

// 일정 상세: 행 몸통을 누르면 메모·요약을 보고 고친다. 완료는 행 오른쪽 버튼으로만 (ADR-0034)
export function MemoSheet({ hd, period, onClose }: { hd: HabitData; period: Period; onClose: () => void }) {
  const { t } = useTranslation();
  const s = useStore();
  const { habit } = hd;
  const [memo, setText] = useState(habit.memo ?? '');
  const dirty = memo.trim() !== (habit.memo ?? '');
  // 기록 메모 + 건너뛰기 사유 (ADR-0036)
  const notes = [
    ...hd.logs.filter((l) => l.note).map((l) => ({ key: l.id, text: l.note!, when: format(l.timestamp, 'MM/dd') })),
    ...hd.marks.filter((m) => m.note).map((m) => ({ key: m.date, text: `${t('menu.skip')}: ${m.note}`, when: m.date.slice(5).replace('-', '/') })),
  ];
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
