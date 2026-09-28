import { describe, expect, it } from 'vitest';
import { appMinutes, parseEvent, sleepAverage } from './events';
import type { AppEvent } from './types';

const now = new Date(2026, 8, 29, 22, 0).getTime();
const p = (qs: string) => parseEvent(new URLSearchParams(qs), now);

describe('단축어 기록 수신 (ADR-0025)', () => {
  it('앱 열림, ts는 로컬 시각', () =>
    expect(p('event=app_open&app=Instagram&ts=2026-09-29T21:00')).toEqual({ kind: 'app_open', app: 'instagram', ts: new Date(2026, 8, 29, 21, 0).getTime() }));
  it('ts 없으면 받은 시각', () => expect(p('event=app_close&app=instagram')?.ts).toBe(now));
  it('수면은 value(분)', () => expect(p('event=sleep&value=420.4')).toEqual({ kind: 'sleep', ts: now, value: 420 }));
  it.each([
    'event=hack&app=x',
    'app=instagram',
    'event=app_open',
    'event=app_open&app=<script>',
    'event=app_open&app=instagram&ts=어제',
    'event=sleep',
    'event=sleep&value=-5',
    'event=sleep&value=5000',
  ])('저장 안 함: %s', (qs) => expect(p(qs)).toBeNull());
});

describe('SNS·수면 통계 (ADR-0025)', () => {
  const at = (d: number, h: number, m = 0) => new Date(2026, 8, d, h, m).getTime();
  const ev = (kind: AppEvent['kind'], ts: number, app?: string, value?: number): AppEvent => ({ id: String(ts) + kind + app, kind, ts, app, value });
  const W = ['2026-09-28', '2026-10-04'] as const;
  it('열림→닫힘을 앱별로 더하고 많은 순', () => {
    const es = [
      ev('app_open', at(29, 21), 'instagram'), ev('app_close', at(29, 21, 30), 'instagram'),
      ev('app_open', at(30, 9), 'youtube'), ev('app_close', at(30, 10), 'youtube'),
      ev('app_open', at(30, 12), 'instagram'), ev('app_close', at(30, 12, 10), 'instagram'),
    ];
    expect(appMinutes(es, '04:00', ...W)).toEqual([['youtube', 60], ['instagram', 40]]);
  });
  it('닫힘 없는 열림·3시간 넘는 세션·기간 밖은 제외', () => {
    const es = [
      ev('app_open', at(29, 8), 'x'), ev('app_open', at(29, 9), 'x'), ev('app_close', at(29, 9, 20), 'x'),
      ev('app_open', at(29, 10), 'y'), ev('app_close', at(29, 14), 'y'),
      ev('app_open', at(27, 10), 'z'), ev('app_close', at(27, 11), 'z'),
    ];
    expect(appMinutes(es, '04:00', ...W)).toEqual([['x', 20]]);
  });
  it('수면 평균, 없으면 null', () => {
    expect(sleepAverage([ev('sleep', at(29, 8), undefined, 420), ev('sleep', at(30, 8), undefined, 360), ev('sleep', at(20, 8), undefined, 60)], '04:00', ...W)).toBe(390);
    expect(sleepAverage([], '04:00', ...W)).toBeNull();
  });
});
