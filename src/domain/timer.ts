import type { GoalUnit, TimerState } from './types';

// SPEC 4.9: 경과 시간은 저장된 시작 시각 기준으로 계산 (백그라운드 중단 대비)
export const elapsedMs = (t: TimerState, now: number) =>
  t.accumulatedMs + (t.startedAt === null ? 0 : now - t.startedAt);

export const msToUnit = (ms: number, unit: GoalUnit) => (unit === 'hours' ? ms / 3_600_000 : ms / 60_000);

// 자동 정지 시 저장할 값. remaining = 목표 − 기간 내 기존 기록. 아직이면 null
export function autoStopValue(t: TimerState, now: number, remaining: number, unit: GoalUnit): number | null {
  if (remaining <= 0) return null;
  return msToUnit(elapsedMs(t, now), unit) >= remaining ? remaining : null;
}

export function intervalAlertDue(t: TimerState, now: number, minutes: number): boolean {
  const step = minutes * 60_000;
  return step > 0 && Math.floor(elapsedMs(t, now) / step) > Math.floor(t.lastAlertAt / step);
}
