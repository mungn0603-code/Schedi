import { addDays, daysUntil, eachDay } from './date';
import { weekRecap } from './recap';
import { isRoutine } from './schedule';
import { isDue, periodAt, periods, planAt, streak, successRate } from './status';
import { cleanSteps } from './steps';
import { cleanTodos, type ParsedTodo } from './todoParse';
import { cleanVacation } from './vacationDraft';
import type { Ctx, HabitData, Vacation } from './types';

// 대화형 에이전트 (ADR-0062). AI는 기능 이름과 값만 고르고, 조회 결과 계산과 실행은 앱이 한다
// 보내는 것: 일정·루틴의 이름·날짜·시각·완료 여부. 메모 본문과 건너뛴 사유는 보내지 않는다

export type Part = Record<string, unknown>; // Gemini part 그대로 (thoughtSignature를 지켜 다시 보낸다)

export type Card =
  | { kind: 'todos'; items: ParsedTodo[] }
  | { kind: 'complete'; items: { id: string; name: string }[] }
  | { kind: 'postpone'; id: string; name: string; date: string }
  | { kind: 'steps'; id: string; name: string; steps: string[] }
  | { kind: 'vacation'; start: string; end: string };

// 모델이 부른 기능 하나. 조회는 result, 바꾸기는 card + state(확인 전·실행함·취소함)
export interface Call {
  name: string;
  id?: string;
  result?: unknown;
  card?: Card;
  state?: 'pending' | 'done' | 'cancelled';
}

export interface ChatMsg {
  id: string;
  ts: number;
  role: 'user' | 'model';
  parts: Part[];
  calls?: Call[];
  local?: true; // 기기에서 만든 답(키 없음·오류). AI에 보내지 않는다
}

export interface AgentData {
  list: HabitData[];
  vacations: Vacation[];
  ctx: Ctx;
  byId: Map<string, HabitData>;
}

export const READ_TOOLS = ['get_schedule', 'get_routines', 'get_recap'];
const MAX_RANGE = 31;
const MAX_ITEMS = 60;
const HISTORY = 20; // 보내는 최근 메시지 수

const isIso = (v: unknown): v is string => typeof v === 'string' && cleanVacation({ start: v, end: v }) !== null;

// 기간 안의 일정: 한 번짜리는 마감일 기준, 주기 일정은 그날그날. 시작이 오늘 이전이면 안 끝난 지난 일도 함께
export function scheduleView({ list, vacations, ctx }: AgentData, start: string, end: string) {
  if (end < start) [start, end] = [end, start];
  if (daysUntil(start, end) >= MAX_RANGE) end = addDays(start, MAX_RANGE - 1);
  const items: Record<string, unknown>[] = [];
  for (const hd of list) {
    const h = hd.habit;
    if (h.archived) continue;
    if (h.type === 'todo') {
      const due = h.endsOn ?? h.startsOn;
      const p = periodAt(hd, vacations, ctx, h.startsOn);
      if (!p) continue;
      const overdue = due < start && start <= ctx.today && p.status === 'missed';
      if (!overdue && (due < start || due > end)) continue;
      items.push({ id: h.id, name: h.name, date: due, ...(h.dueTime ? { time: h.dueTime, meeting: !!h.meeting } : {}), status: p.status });
    } else if (h.inSchedule) {
      const time = h.reminder.enabled ? h.reminder.times[0] : undefined;
      for (const d of eachDay(start, end)) {
        if (!isDue(hd, d)) continue;
        items.push({ id: h.id, name: h.name, date: d, ...(time ? { time } : {}), recurring: true, status: periodAt(hd, vacations, ctx, d)?.status });
      }
    }
  }
  items.sort((a, b) => `${a.date}${a.time ?? ''}`.localeCompare(`${b.date}${b.time ?? ''}`));
  return { today: ctx.today, start, end, items: items.slice(0, MAX_ITEMS) };
}

// 루틴: 오늘 할 차례인지, 오늘 상태, 연속, 지금까지 달성률
export function routinesView({ list, vacations, ctx }: AgentData) {
  return {
    today: ctx.today,
    routines: list
      .filter((hd) => isRoutine(hd) && !hd.habit.archived && hd.plans.length)
      .map((hd) => {
        const plan = planAt(hd.plans, ctx.today);
        const p = periodAt(hd, vacations, ctx, ctx.today);
        const ps = periods(hd, vacations, ctx);
        const rate = successRate(ps);
        const r = hd.habit.reminder;
        return {
          id: hd.habit.id,
          name: hd.habit.name,
          days: plan.rule.kind === 'daily' ? 'daily' : plan.rule.days,
          ...(plan.rule.kind === 'monthDays' ? { monthDays: true } : {}),
          ...(r.enabled && r.times[0] ? { time: r.times[0] } : {}),
          goal: `${plan.goal.value} ${plan.goal.unit}/${plan.goal.interval}`,
          today: p ? { status: p.status, done: p.sum } : 'not scheduled',
          streak: streak(ps),
          ...(rate === null ? {} : { rate: Math.round(rate * 100) }),
        };
      }),
  };
}

// 회고 숫자. 건너뛴 사유(notes)는 빼고 보낸다
export function recapView(d: AgentData) {
  const r = weekRecap(d.list, d.vacations, d.ctx);
  return { ...r, habits: r.habits.map(({ notes: _notes, ...h }) => h) };
}

// 신뢰 경계: 바꾸는 기능의 값을 검사해 확인 카드로. 틀리면 모델에 돌려줄 오류
export function toCard(name: string, args: Record<string, unknown>, d: AgentData, summaryLabel: string): Card | { error: string } {
  const today = d.ctx.today;
  const habit = (id: unknown) => (typeof id === 'string' ? d.byId.get(id)?.habit : undefined);
  switch (name) {
    case 'add_todos': {
      const items = cleanTodos(args.todos, today, summaryLabel);
      return items.length ? { kind: 'todos', items } : { error: 'no valid todos' };
    }
    case 'complete': {
      const ids = Array.isArray(args.ids) ? [...new Set(args.ids)] : [];
      const items = ids.flatMap((id) => {
        const h = habit(id);
        return h && !h.archived && h.type !== 'bad' ? [{ id: h.id, name: h.name }] : [];
      });
      return items.length ? { kind: 'complete', items } : { error: 'unknown ids. call get_schedule or get_routines first' };
    }
    case 'postpone': {
      const h = habit(args.id);
      if (!h || h.type !== 'todo') return { error: 'unknown todo id. call get_schedule first' };
      if (!isIso(args.date) || args.date < today) return { error: 'date must be YYYY-MM-DD, today or later' };
      return { kind: 'postpone', id: h.id, name: h.name, date: args.date };
    }
    case 'break_down': {
      const h = habit(args.id);
      if (!h) return { error: 'unknown id. call get_schedule first' };
      const steps = cleanSteps(args.steps, h.memo ?? '');
      return steps ? { kind: 'steps', id: h.id, name: h.name, steps } : { error: 'no new steps' };
    }
    case 'add_vacation': {
      const v = cleanVacation(args);
      return v ? { kind: 'vacation', ...v } : { error: 'invalid dates' };
    }
  }
  return { error: `unknown function ${name}` };
}

// 모델 응답의 functionCall 하나를 처리. 조회는 바로 계산, 바꾸기는 확인 카드
export function resolveCall(fc: { name?: unknown; id?: unknown; args?: unknown }, d: AgentData, summaryLabel: string): Call {
  const name = typeof fc.name === 'string' ? fc.name : '';
  const args = (fc.args && typeof fc.args === 'object' ? fc.args : {}) as Record<string, unknown>;
  const base = { name, ...(typeof fc.id === 'string' ? { id: fc.id } : {}) };
  if (name === 'get_schedule') {
    const start = isIso(args.start) ? args.start : d.ctx.today;
    return { ...base, result: scheduleView(d, start, isIso(args.end) ? args.end : start) };
  }
  if (name === 'get_routines') return { ...base, result: routinesView(d) };
  if (name === 'get_recap') return { ...base, result: recapView(d) };
  const card = toCard(name, args, d, summaryLabel);
  return 'error' in card ? { ...base, result: card } : { ...base, card, state: 'pending' };
}

const responseOf = (c: Call) => ({
  functionResponse: {
    ...(c.id ? { id: c.id } : {}),
    name: c.name,
    response:
      c.result ??
      { status: c.state === 'done' ? 'confirmed and applied by user' : c.state === 'cancelled' ? 'cancelled by user' : 'shown to user, waiting for confirmation button' },
  },
});

// 저장한 대화 → API contents. 모델이 부른 기능마다 응답을 1:1로 붙이고, 같은 역할이 이어지면 합친다
export function toContents(msgs: ChatMsg[]) {
  const sent = msgs.filter((m) => !m.local).slice(-HISTORY);
  const first = sent.findIndex((m) => m.role === 'user');
  const out: { role: 'user' | 'model'; parts: Part[] }[] = [];
  const push = (role: 'user' | 'model', parts: Part[]) => {
    const last = out[out.length - 1];
    if (last?.role === role) last.parts.push(...parts);
    else out.push({ role, parts: [...parts] });
  };
  for (const m of first < 0 ? [] : sent.slice(first)) {
    push(m.role, m.parts);
    if (m.calls?.length) push('user', m.calls.map(responseOf));
  }
  return out;
}

export const textOf = (parts: Part[]) =>
  parts.filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text as string).join('').trim();
