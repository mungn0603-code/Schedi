import { addDays } from './date';
import { fireTime, HORIZON_DAYS } from './reminders';
import { isRoutine } from './schedule';
import { isDue, periodAt } from './status';
import type { Ctx, HabitData, Vacation } from './types';

// 캘린더 구독 피드 (ADR-0053): 일정 페이지 항목을 오늘부터 HORIZON_DAYS일 .ics로. 완료·건너뜀은 뺀다
// 미팅 = 시작부터 1시간, 시각 있는 마감·주기 일정 = 그 시각, 시각 없음 = 하루 종일
export function calendarIcs(list: HabitData[], vacations: Vacation[], ctx: Ctx, now: number, deadline: (name: string) => string): string {
  const events: string[][] = [];
  const add = (hd: HabitData, d: string, time: string | undefined, hours: number, summary: string) => {
    const at = time ? fireTime(d, time, ctx.dayStartsAt) : 0;
    events.push([
      'BEGIN:VEVENT',
      `UID:${hd.habit.id}-${d}@schedi`,
      `DTSTAMP:${utc(now)}`,
      ...(time
        ? [`DTSTART:${utc(at)}`, ...(hours ? [`DTEND:${utc(at + hours * 3600_000)}`] : [])]
        : [`DTSTART;VALUE=DATE:${d.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${addDays(d, 1).replace(/-/g, '')}`]),
      `SUMMARY:${esc(summary)}`,
      'END:VEVENT',
    ]);
  };
  const last = addDays(ctx.today, HORIZON_DAYS);
  const pending = (hd: HabitData, d: string) => periodAt(hd, vacations, ctx, d)?.status === 'pending';
  for (const hd of list) {
    const h = hd.habit;
    if (h.archived || isRoutine(hd)) continue;
    if (h.type === 'todo') {
      const d = h.endsOn;
      if (!d || d < ctx.today || d > last || !pending(hd, d)) continue;
      const meeting = !!(h.meeting && h.dueTime);
      add(hd, d, h.dueTime, meeting ? 1 : 0, h.dueTime && !meeting ? deadline(h.name) : h.name);
      continue;
    }
    // 주기 일정: 시각은 리마인더 첫 시각 (ADR-0033)
    const time = h.reminder.enabled && h.reminder.mode === 'custom' ? h.reminder.times[0] : undefined;
    for (let i = 0; i <= HORIZON_DAYS; i++) {
      const d = addDays(ctx.today, i);
      if (isDue(hd, d) && pending(hd, d)) add(hd, d, time, 0, h.name);
    }
  }
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Schedi//Schedi//KO',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:Schedi',
    'X-PUBLISHED-TTL:PT1H',
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    ...events.flat(),
    'END:VCALENDAR',
  ]
    .map(fold)
    .join('\r\n') + '\r\n';
}

const utc = (t: number) => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const esc = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n');

// RFC 5545 3.1: 한 줄 75바이트까지, 넘으면 CRLF + 공백으로 접는다. 글자 중간에서 자르지 않는다
function fold(line: string): string {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = '';
  for (const ch of line) {
    if (enc.encode(cur + ch).length > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = '';
    }
    cur += ch;
  }
  out.push(cur);
  return out.join('\r\n ');
}
