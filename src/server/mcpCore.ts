// MCP 서버 핵심 (ADR-0067). Edge Function(Deno)에서 메모리 IndexedDB 위에 앱의 Dexie 코드를 그대로 돌린다.
// 조회·작업 규칙(src/domain, src/db/actions)을 서버에 다시 만들지 않고, 바뀐 필드는 동기화 미들웨어가 outbox에 적는다
import 'fake-indexeddb/auto';
import { db } from '../db/db';
import { indexData, loadData, makeCtx } from '../db/load';
import { runCard } from '../db/runCard';
import { applyRemote, clearLocal, setSyncUser } from '../db/sync';
import { resolveCall, type AgentData } from '../domain/agent';
import type { Change, RemoteRow } from '../domain/sync';
import { agent as enAgent, menu as enMenu } from '../i18n/en.json';
import { agent as koAgent, menu as koMenu } from '../i18n/ko.json';
import { calendar, TOOLS, todoRules } from '../services/gemini';

type Decl = { name: string; description: string; parameters: Record<string, unknown> };
// 앱의 승인 카드 문구는 뺀다. MCP에서는 부르면 바로 저장되고, 확인은 Claude 앱이 받는다
const noCard = (s: string) => s.replace(/\.? ?사용자(가 확인 카드에서 눌러야 저장된다| 확인 후 저장)/, '');
export const TOOL_DEFS = (TOOLS[0].functionDeclarations as Decl[]).map((d) => ({ name: d.name, description: noCard(d.description), inputSchema: d.parameters }));

export const INSTRUCTIONS = [
  'Schedi는 일정·루틴 관리 앱이다. 도구 결과의 today(사용자 시간대의 오늘)와 calendar(이번 주·다음 주와 날짜별 요일)를 기준으로 날짜를 계산한다. 아직 결과가 없으면 get_schedule부터 부른다.',
  '먼저 get_schedule·get_routines로 id를 찾은 뒤 바꾸는 도구를 부른다. 바꾸는 도구는 부르면 바로 저장된다.',
  'add_todos 규칙:',
  ...todoRules('today'),
].join('\n');

// 한 isolate가 여러 요청을 받을 수 있다. 메모리 DB가 하나뿐이라 요청을 한 줄로 세워 사용자 데이터가 섞이지 않게 한다
let queue: Promise<unknown> = Promise.resolve();
const serial = <T>(fn: () => Promise<T>): Promise<T> => {
  const p = queue.then(fn, fn);
  queue = p.catch(() => {});
  return p;
};

export interface ToolRun {
  result: unknown;
  changes: Change[];
}

// 사용자 시간대 벽시계와 런타임 벽시계의 차이(ms). 날짜 계산(date-fns)은 런타임 시간대를 쓰는데,
// Edge Function은 시간대를 바꿀 수 없어서 타임스탬프를 이만큼 옮겨 계산하고 저장할 때 되돌린다
export function shiftMs(ts: number, tz: string) {
  const p = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(ts));
  const g = (t: string) => Number(p.find((x) => x.type === t)!.value);
  const user = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second')) - Math.floor(ts / 1000) * 1000;
  return user + new Date(ts).getTimezoneOffset() * 60_000;
}

// ponytail: 기록(logs.timestamp)만 옮긴다. createdAt 등 날짜 계산에 안 쓰는 시각은 그대로
const moveLogs = (rows: RemoteRow[], f: (ts: number) => number) =>
  rows.map((r) => (r.tbl === 'logs' && typeof r.data.timestamp === 'number' ? { ...r, data: { ...r.data, timestamp: f(r.data.timestamp) } } : r));

// rows: 그 사용자의 records 전체
export function callTool(userId: string, rows: RemoteRow[], name: string, args: Record<string, unknown>, realNow: number): Promise<ToolRun> {
  return serial(async () => {
    setSyncUser(null);
    await clearLocal(db);
    try {
      const tz = (rows.find((r) => r.tbl === 'settings')?.data.timeZone as string | undefined) ?? 'Asia/Seoul';
      const there = (ts: number) => ts + shiftMs(ts, tz);
      const back = (ts: number) => ts - shiftMs(ts - shiftMs(ts, tz), tz);
      const now = there(realNow);
      await applyRemote(db, moveLogs(rows, there)); // 받은 행 표시라 outbox에 적지 않는다
      const d = await loadData();
      const byId = indexData(d);
      const data: AgentData = { list: [...byId.values()], vacations: d.vacations, ctx: makeCtx(d.settings, now), byId };
      const cal = calendar(data.ctx.today, data.ctx.weekStartsOn);
      const t = d.settings.language === 'en' ? { agent: enAgent, menu: enMenu } : { agent: koAgent, menu: koMenu };
      const call = resolveCall({ name, args, id: '1' }, data, t.agent.summaryLabel);
      if (!call.card) return { result: { today: data.ctx.today, calendar: cal, ...wrap(call.result) }, changes: [] };
      setSyncUser(userId);
      await runCard(call.card, data, now, t.menu.copySuffix);
      const changes = (await db.outbox.orderBy('seq').toArray()).map(({ seq: _, ...c }) =>
        c.tbl === 'logs' && typeof c.set?.timestamp === 'number' ? { ...c, set: { ...c.set, timestamp: back(c.set.timestamp) } } : c,
      );
      return { result: { today: data.ctx.today, saved: call.card }, changes };
    } finally {
      setSyncUser(null);
      await clearLocal(db);
    }
  });
}

const wrap = (r: unknown) => (r && typeof r === 'object' && !Array.isArray(r) ? (r as Record<string, unknown>) : { result: r });

// 배포 검증용: 고정 입력으로 조회·작업을 돌린 결과. 배포본(/health?selftest)과 로컬 결과가 같으면 묶음이 온전하다
export async function selfTest() {
  const plan = (habitId: string) => ({ id: `p-${habitId}`, habitId, effectiveFrom: '2026-06-01', rule: { kind: 'daily' }, goal: { value: 1, unit: 'check', interval: 'day' } });
  const habit = (id: string, o: Record<string, unknown>) => ({
    id, name: id, icon: '', color: '', type: 'good', startsOn: '2026-06-01', streakEnabled: true, excludeFromDailyProgress: false,
    reminder: { enabled: false, mode: 'custom', times: [] }, order: 0, archived: false, createdAt: 0, ...o,
  });
  const row = (tbl: RemoteRow['tbl'], id: string, data: Record<string, unknown>): RemoteRow => ({ tbl, id, data, field_ts: { id: '0000000000001-0000-a' }, deleted_ts: null, seq: 1 });
  const rows = [
    row('habits', 'todo', habit('todo', { type: 'todo', endsOn: '2026-06-12' })),
    row('habits', 'run', habit('run', { name: '달리기' })),
    row('plans', 'p-todo', plan('todo')),
    row('plans', 'p-run', plan('run')),
    row('logs', 'l1', { id: 'l1', habitId: 'run', timestamp: Date.UTC(2026, 5, 8, 23, 0), value: 1 }), // 서울 6/9 08:00
    row('settings', 'app', { id: 'app', dayStartsAt: '04:00', weekStartsOn: 1, language: 'ko', timeZone: 'Asia/Seoul' }),
  ];
  const now = Date.UTC(2026, 5, 10, 1, 0);
  const out: unknown[] = [];
  for (const [name, args] of [
    ['get_schedule', { start: '2026-06-10', end: '2026-06-12' }],
    ['get_routines', {}],
    ['complete', { ids: ['todo', 'run'] }],
    ['add_todos', { todos: [{ name: '치과', date: '2026-06-11', time: '15:00', meeting: true }] }],
    ['postpone', { id: 'todo', date: '2026-06-01' }],
  ] as const) {
    const r = await callTool('selftest', rows, name, args, now);
    out.push({ name, result: r.result, changes: r.changes.map(({ hlc: _, ...c }) => c) });
  }
  // 무작위 id는 지운다
  return JSON.parse(JSON.stringify(out).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, 'uuid'));
}
