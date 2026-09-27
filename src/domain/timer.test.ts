import { describe, expect, it } from 'vitest';
import { autoStopValue, elapsedMs, intervalAlertDue } from './timer';
import type { TimerState } from './types';

const MIN = 60_000;
const t0: TimerState = { habitId: 'h', startedAt: 0, accumulatedMs: 0, lastAlertAt: 0 };

describe('SPEC 8장 Phase 3', () => {
  it('T19 목표 30분, 자동 정지 → 30분에 정지, Log 30', () => {
    expect(autoStopValue(t0, 29 * MIN, 30, 'minutes')).toBeNull();
    expect(autoStopValue(t0, 30 * MIN, 30, 'minutes')).toBe(30);
  });
  it('T20 백그라운드 10분 후 복귀 → 경과 10분', () => {
    // 틱 없이 시작 시각만으로 계산
    expect(elapsedMs(t0, 10 * MIN)).toBe(10 * MIN);
    expect(elapsedMs({ ...t0, startedAt: null, accumulatedMs: 5 * MIN }, 99 * MIN)).toBe(5 * MIN);
  });
  it('간격 알림은 경계를 넘을 때 1회', () => {
    expect(intervalAlertDue(t0, 4 * MIN, 5)).toBe(false);
    expect(intervalAlertDue(t0, 5 * MIN, 5)).toBe(true);
    expect(intervalAlertDue({ ...t0, lastAlertAt: 5 * MIN }, 6 * MIN, 5)).toBe(false);
  });
});
