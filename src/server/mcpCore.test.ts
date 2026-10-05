import { afterAll, expect, it } from 'vitest';
import type { RemoteRow } from '../domain/sync';
import { callTool, shiftMs, TOOL_DEFS } from './mcpCore';

// Node는 TZ를 바꾸면 바로 적용한다 (앱 tsconfig에 node 타입이 없어 globalThis로 접근)
const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
const oldTz = env.TZ;
const setTz = (tz: string) => {
  env.TZ = tz;
};
afterAll(() => setTz(oldTz ?? ''));

const row = (tbl: RemoteRow['tbl'], id: string, data: Record<string, unknown>): RemoteRow => ({
  tbl, id, data, field_ts: { id: '0000000000001-0000-a' }, deleted_ts: null, seq: 1,
});
const rows: RemoteRow[] = [
  row('habits', 't1', {
    id: 't1', name: '보고서', icon: '', color: '', type: 'todo', startsOn: '2026-06-01', endsOn: '2026-06-12', streakEnabled: true,
    excludeFromDailyProgress: false, reminder: { enabled: false, mode: 'custom', times: [] }, order: 0, archived: false, createdAt: 0, memo: '비밀',
  }),
  row('plans', 'p1', { id: 'p1', habitId: 't1', effectiveFrom: '2026-06-01', rule: { kind: 'daily' }, goal: { value: 1, unit: 'check', interval: 'day' } }),
  row('settings', 'app', { id: 'app', dayStartsAt: '04:00', weekStartsOn: 1, language: 'ko', timeZone: 'Asia/Seoul' }),
];
// 2026-06-10 01:00 UTC = 서울 10:00 (UTC로는 아직 6/10 04:00 전이라 논리 날짜가 6/9가 된다)
const now = Date.UTC(2026, 5, 10, 1, 0);

it('도구 목록은 에이전트 함수와 같다 (T105)', () => {
  expect(TOOL_DEFS.map((d) => d.name)).toContain('get_schedule');
  expect(TOOL_DEFS.find((d) => d.name === 'complete')?.inputSchema).toMatchObject({ type: 'object', required: ['ids'] });
  // 앱의 승인 카드 문구는 MCP 설명에 남기지 않는다
  expect(TOOL_DEFS.filter((d) => /확인 (후|카드)/.test(d.description)).map((d) => d.name)).toEqual([]);
  expect(TOOL_DEFS.find((d) => d.name === 'complete')?.description).toBe('할 일이나 오늘 루틴을 완료로 체크한다');
});

it.each(['UTC', 'America/New_York'])('런타임 시간대(%s)와 상관없이 사용자 시간대 오늘 기준, 조회는 바꾸지 않는다 (T105)', async (runtime) => {
  setTz(runtime);
  const r = await callTool('u1', rows, 'get_schedule', { start: '2026-06-10', end: '2026-06-12' }, now);
  expect(r.changes).toEqual([]);
  expect(r.result).toMatchObject({ today: '2026-06-10' });
  expect(JSON.stringify(r.result)).toContain('보고서');
  expect(JSON.stringify(r.result)).not.toContain('비밀');
});

it('완료는 기록을 만들고 바뀐 필드만 돌려준다, 요청 사이에 데이터가 남지 않는다 (T105)', async () => {
  const r = await callTool('u1', rows, 'complete', { ids: ['t1'] }, now);
  expect(r.changes).toHaveLength(1);
  expect(r.changes[0]).toMatchObject({ tbl: 'logs', set: { habitId: 't1', value: 1, timestamp: now } }); // 옮겨 계산한 시각을 실제 시각으로 되돌림
  const other = await callTool('u2', [], 'get_routines', {}, now);
  expect(JSON.stringify(other.result)).not.toContain('보고서');
});

it('없는 id는 오류, 저장하지 않는다 (T105)', async () => {
  const r = await callTool('u1', rows, 'postpone', { id: 'nope', date: '2026-06-20' }, now);
  expect(r.changes).toEqual([]);
  expect(JSON.stringify(r.result)).toContain('error');
});

it('시간대 차이: 런타임 UTC면 서울은 +9시간 (T105)', () => {
  setTz('UTC');
  expect(shiftMs(now, 'Asia/Seoul')).toBe(9 * 3600_000);
  expect(shiftMs(now, 'UTC')).toBe(0);
});
