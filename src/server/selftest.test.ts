import { expect, it } from 'vitest';
import { selfTest } from './mcpCore';

// 배포본과 비교할 기준값을 남긴다 (scratch 비교용). 결과 형태가 그럴듯한지만 본다
it('자체 시험: 오늘 6/10, 완료 2건, 할 일 추가, 과거 미루기는 오류 (T105)', async () => {
  const r = await selfTest();
  expect(r.map((x: { name: string }) => x.name)).toEqual(['get_schedule', 'get_routines', 'complete', 'add_todos', 'postpone']);
  expect(r[0].result.today).toBe('2026-06-10');
  expect(r[2].changes).toHaveLength(2);
  expect(r[3].changes.some((c: { tbl: string }) => c.tbl === 'plans')).toBe(true);
  expect(r[4].result.error).toBeTruthy();
});
