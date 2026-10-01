import { describe, expect, it } from 'vitest';
import { calendarIcs } from './calendar';
import type { Habit, HabitData } from './types';

const day = (d: number) => `2026-06-${String(d).padStart(2, '0')}`;
const ctx = { dayStartsAt: '04:00', weekStartsOn: 1, today: day(3) };
const now = new Date(2026, 5, 3, 8, 0).getTime();
const off = { enabled: false, mode: 'auto' as const, times: [] };

function hd(o: Partial<Habit>, logs: [number, number][] = []): HabitData {
  const id = o.id ?? 'h';
  return {
    habit: {
      id, name: '일', icon: '📝', color: '', type: 'todo', startsOn: day(3), endsOn: day(5), secondaryGroupIds: [], streakEnabled: false,
      excludeFromDailyProgress: false, reminder: off, order: 0, archived: false, createdAt: 0, ...o,
    },
    plans: [{ id: 'p', habitId: id, effectiveFrom: day(1), rule: { kind: 'daily' }, goal: { value: 1, unit: 'check', interval: 'day' } }],
    logs: logs.map(([timestamp, value], i) => ({ id: `l${i}`, habitId: id, timestamp, value })),
    marks: [],
  };
}
const ics = (list: HabitData[]) => calendarIcs(list, [], ctx, now, (n) => `${n} 마감`);
const utc = (m: number, d: number, h: number, min = 0) => new Date(2026, m, d, h, min).toISOString().replace(/[-:]/g, '').replace('.000', '');

describe('캘린더 피드 (ADR-0053)', () => {
  it('T83 미팅 1시간, 마감은 시각만, 시각 없으면 하루 종일, 주기 일정은 매 예정일', () => {
    const out = ics([
      hd({ id: 'm', name: '팀 미팅', dueTime: '18:00', meeting: true }),
      hd({ id: 'd', name: '보고서', dueTime: '18:00' }),
      hd({ id: 'a', name: '은행' }),
      hd({ id: 'c', name: '수업', type: 'good', inSchedule: true, endsOn: day(4), reminder: { enabled: true, mode: 'custom', times: ['09:00'] } }),
    ]);
    expect(out.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(out.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(out).toContain(`UID:m-2026-06-05@schedi\r\nDTSTAMP:${utc(5, 3, 8)}\r\nDTSTART:${utc(5, 5, 18)}\r\nDTEND:${utc(5, 5, 19)}\r\nSUMMARY:팀 미팅`);
    expect(out).toContain(`DTSTART:${utc(5, 5, 18)}\r\nSUMMARY:보고서 마감`);
    expect(out).toContain('DTSTART;VALUE=DATE:20260605\r\nDTEND;VALUE=DATE:20260606\r\nSUMMARY:은행');
    expect(out.match(/SUMMARY:수업/g)).toHaveLength(2); // 6/3, 6/4
    expect(out).toContain(`DTSTART:${utc(5, 3, 9)}\r\nSUMMARY:수업`);
  });
  it('T83 루틴·완료·지난 것·14일 밖·보관은 빼고, 특수문자 이스케이프, 75바이트 접기', () => {
    const out = ics([
      hd({ id: 'r', type: 'good' }),
      hd({ id: 'x' }, [[new Date(2026, 5, 3, 9).getTime(), 1]]),
      hd({ id: 'p', startsOn: day(1), endsOn: day(2) }),
      hd({ id: 'f', endsOn: day(18) }),
      hd({ id: 'z', archived: true }),
      hd({ id: 'e', name: 'a,b;c\\d' }),
      hd({ id: 'l', name: '가'.repeat(40) }),
    ]);
    expect(out.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(out).toContain('SUMMARY:a\\,b\\;c\\\\d');
    for (const line of out.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(out.replace(/\r\n /g, '')).toContain(`SUMMARY:${'가'.repeat(40)}`);
  });
});
