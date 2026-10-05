// 에이전트 작업 하나를 저장한다 (ADR-0064). 앱의 에이전트 탭과 MCP 서버(ADR-0067)가 함께 쓴다
import type { AgentData, Card } from '../domain/agent';
import { logicalDate, timestampFor } from '../domain/date';
import { periodAt } from '../domain/status';
import { appendSteps, toggleStep } from '../domain/steps';
import {
  addLog, addTodos, addVacation, applyChange, deleteHabit, deleteLogs, deleteVacation, duplicateHabit, editTodo,
  postponeTodo, setArchived, setMark, setMemo,
} from './actions';

export async function runCard(card: Card, d: AgentData, now: number, copySuffix: string) {
  const { byId, ctx, vacations } = d;
  const today = ctx.today;
  if (card.kind === 'todos') {
    const orders = d.list.map((hd) => hd.habit.order);
    return addTodos(card.items, orders.length ? Math.max(...orders) + 1 : 0, now, today);
  }
  if (card.kind === 'complete') {
    for (const { id } of card.items) {
      const hd = byId.get(id);
      if (!hd) continue;
      const p = periodAt(hd, vacations, ctx, hd.habit.type === 'todo' ? hd.habit.startsOn : today);
      if (p && p.status !== 'completed') await addLog(id, timestampFor(today, ctx.dayStartsAt, today, now), p.plan.goal.value - p.sum);
    }
    return;
  }
  const memo = 'id' in card ? (byId.get(card.id)?.habit.memo ?? '') : '';
  const ts = 'date' in card ? timestampFor(card.date, ctx.dayStartsAt, today, now) : now;
  switch (card.kind) {
    case 'postpone': return postponeTodo(card.id, card.date);
    case 'steps': return setMemo(card.id, appendSteps(memo, card.steps));
    case 'vacation': return addVacation(card.start, card.end);
    case 'deleteVacation': return deleteVacation(card.id);
    case 'skip': return setMark(card.id, card.date, 'skipped', card.note);
    case 'unskip': return setMark(card.id, card.date, null);
    case 'undo': {
      // 그날 기록과 표시를 지운다. 할 일은 어느 날 기록이든 전부 (길게 누르기 메뉴의 초기화와 같음, ADR-0015)
      const hd = byId.get(card.id);
      if (!hd) return;
      const logs = hd.habit.type === 'todo' ? hd.logs : hd.logs.filter((l) => logicalDate(l.timestamp, ctx.dayStartsAt) === card.date);
      await deleteLogs(logs.map((l) => l.id));
      return setMark(card.id, card.date, null);
    }
    case 'log': return addLog(card.id, ts, card.value);
    case 'edit': return editTodo(card.id, card.patch);
    case 'memo': return setMemo(card.id, `${memo}\n${card.text}`.trim());
    case 'step': return setMemo(card.id, toggleStep(memo, card.index));
    case 'delete': return deleteHabit(card.id);
    case 'duplicate': return duplicateHabit(card.id, copySuffix);
    case 'archive': return setArchived(card.id, card.archived);
    case 'routine': {
      const hd = byId.get(card.id);
      return hd && applyChange(hd, card.change, today);
    }
  }
}
