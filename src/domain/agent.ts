import { addDays, daysUntil, eachDay } from './date';
import { weekRecap, type Change } from './recap';
import { isRoutine } from './schedule';
import { isDue, periodAt, periods, planAt, streak, successRate } from './status';
import { cleanSteps, MAX_MEMO, memoLines } from './steps';
import { cleanTodos, type ParsedTodo } from './todoParse';
import { cleanVacation } from './vacationDraft';
import type { Ctx, HabitData, Vacation } from './types';

// 대화형 에이전트 (ADR-0062). AI는 기능 이름과 값만 고르고, 조회 결과 계산과 실행은 앱이 한다
// 보내는 것: 일정·루틴의 이름·날짜·시각·완료 여부. 메모 본문과 건너뛴 사유는 보내지 않는다

export type Part = Record<string, unknown>; // Gemini part 그대로 (thoughtSignature를 지켜 다시 보낸다)

// 할 일 편집으로 바꿀 값. time: null = 시각 빼기
export interface EditPatch {
  name?: string;
  date?: string; // 마감일
  start?: string;
  time?: string | null;
  meeting?: boolean;
}

type One = { id: string; name: string };
export type Card =
  | { kind: 'todos'; items: ParsedTodo[] }
  | { kind: 'complete'; items: One[] }
  | ({ kind: 'postpone'; date: string } & One)
  | ({ kind: 'steps'; steps: string[] } & One)
  | { kind: 'vacation'; start: string; end: string }
  // 기록·편집·정리·루틴 (ADR-0063). 길게 누르기 메뉴와 같은 동작
  | ({ kind: 'skip'; date: string; note?: string } & One)
  | ({ kind: 'unskip' | 'undo'; date: string } & One)
  | ({ kind: 'log'; date: string; value: number } & One)
  | ({ kind: 'edit'; patch: EditPatch } & One)
  | ({ kind: 'memo'; text: string } & One)
  | ({ kind: 'step'; step: string; index: number } & One)
  | ({ kind: 'delete' | 'duplicate' } & One)
  | ({ kind: 'archive'; archived: boolean } & One)
  | ({ kind: 'routine'; change: Change } & One)
  | { kind: 'deleteVacation'; id: string; start: string; end: string };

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

const MAX_RANGE = 31;
const MAX_NAME = 80;
const MAX_VALUE = 10_000;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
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
      // dday: 마감까지 남은 날(0 = 오늘, 음수 = 지남)
      items.push({ id: h.id, name: h.name, date: due, dday: daysUntil(ctx.today, due), ...(h.dueTime ? { time: h.dueTime, meeting: !!h.meeting } : {}), status: p.status });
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
    archived: list.filter((hd) => hd.habit.archived).map((hd) => ({ id: hd.habit.id, name: hd.habit.name })),
  };
}

// 질문마다 함께 보내는 오늘~6일 뒤 일정과 루틴. 흔한 질문을 조회 요청 없이 한 번에 답하게 한다 (ADR-0063)
export const snapshot = (d: AgentData) => ({
  schedule: scheduleView(d, d.ctx.today, addDays(d.ctx.today, 6)),
  routines: routinesView(d).routines,
});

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
    case 'delete_vacation': {
      const v = d.vacations.find((x) => x.id === args.id);
      return v ? { kind: 'deleteVacation', id: v.id, start: v.start, end: v.end } : { error: 'unknown vacation id. call get_vacations first' };
    }
  }
  // 아래는 항목 하나를 대상으로 하는 기능. 이름은 앱이 붙인다
  const hd = typeof args.id === 'string' ? d.byId.get(args.id) : undefined;
  if (!hd) return { error: 'unknown id. find it in [지금 기록] or call get_schedule / get_routines first' };
  const h = hd.habit;
  const one = { id: h.id, name: h.name };
  // 기록 날짜: 없으면 오늘, 앞날은 안 된다 (길게 누르기 메뉴와 같음)
  const date = args.date === undefined ? today : isIso(args.date) && args.date <= today ? args.date : null;
  const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
  switch (name) {
    case 'skip':
    case 'unskip':
    case 'undo': {
      if (!date) return { error: 'date must be YYYY-MM-DD, today or earlier' };
      if (name !== 'skip') return { kind: name, ...one, date };
      const note = str(args.note, MAX_NAME);
      return { kind: 'skip', ...one, date, ...(note ? { note } : {}) };
    }
    case 'log_value': {
      if (!date) return { error: 'date must be YYYY-MM-DD, today or earlier' };
      if (planAt(hd.plans, date).goal.unit === 'check') return { error: 'check-type item. use complete instead' };
      const value = args.value;
      return typeof value === 'number' && value > 0 && value <= MAX_VALUE ? { kind: 'log', ...one, date, value: Math.round(value * 100) / 100 } : { error: 'value must be a positive number' };
    }
    case 'edit': {
      const patch: EditPatch = {};
      const nm = str(args.name, MAX_NAME);
      if (nm && nm !== h.name) patch.name = nm;
      if (h.type === 'todo') {
        if (isIso(args.date)) patch.date = args.date;
        if (isIso(args.start)) patch.start = args.start;
        const end = patch.date ?? h.endsOn ?? h.startsOn;
        if ((patch.start ?? h.startsOn) > end) patch.start = end; // 마감보다 늦은 시작일은 마감일로
        if (args.time === '' || args.time === null) patch.time = null;
        else if (typeof args.time === 'string' && TIME.test(args.time)) patch.time = args.time;
        if (typeof args.meeting === 'boolean' && (patch.time ?? h.dueTime)) patch.meeting = args.meeting;
      }
      return Object.keys(patch).length ? { kind: 'edit', ...one, patch } : { error: 'nothing to change. routines: only name here, use change_routine for days/time/goal' };
    }
    case 'add_memo': {
      const text = str(args.text, MAX_MEMO);
      if (!text) return { error: 'empty text' };
      return `${h.memo ?? ''}\n${text}`.trim().length > MAX_MEMO ? { error: 'memo is full' } : { kind: 'memo', ...one, text };
    }
    case 'check_step': {
      // 메모는 보내지 않으므로 사용자가 말한 단계 이름을 기기에서 메모 줄과 맞춘다
      const want = str(args.step, MAX_NAME);
      const lines = memoLines(h.memo ?? '').map((l, index) => ({ ...l, index })).filter((l) => l.step);
      const hit = lines.filter((l) => l.text === want);
      const near = hit.length ? hit : want ? lines.filter((l) => l.text.includes(want) || want.includes(l.text)) : [];
      if (near.length !== 1) return { error: near.length ? 'several steps match. ask which one' : 'no matching step' };
      return { kind: 'step', ...one, step: near[0].text, index: near[0].index };
    }
    case 'delete':
    case 'duplicate':
      return { kind: name, ...one };
    case 'archive':
      return { kind: 'archive', ...one, archived: args.archived !== false };
    case 'change_routine': {
      if (h.type === 'todo') return { error: 'one-time todo. use edit or postpone' };
      const plan = planAt(hd.plans, today);
      const change: Change = {};
      if (Array.isArray(args.days)) {
        const days = [...new Set(args.days.filter((x): x is number => Number.isInteger(x) && x >= 0 && x <= 6))].sort();
        if (days.length) change.days = days;
      }
      if (typeof args.time === 'string' && TIME.test(args.time)) change.time = args.time;
      if (plan.goal.unit !== 'check' && Number.isInteger(args.goal) && (args.goal as number) >= 1 && (args.goal as number) <= 1000 && args.goal !== plan.goal.value)
        change.goal = args.goal as number;
      return Object.keys(change).length ? { kind: 'routine', ...one, change } : { error: 'nothing valid to change' };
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
  if (name === 'get_vacations') return { ...base, result: { today: d.ctx.today, vacations: d.vacations.map(({ id, name, start, end }) => ({ id, ...(name ? { name } : {}), start, end })) } };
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
