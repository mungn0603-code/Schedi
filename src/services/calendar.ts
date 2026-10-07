// 캘린더 구독 피드 (ADR-0053). 앱이 만든 .ics를 올리고, iPhone 캘린더가 webcal 주소로 구독한다
const FEED = 'srxaxmpiwbivtaoybkib.supabase.co/functions/v1/calendar-feed';

export const feedUrl = (token: string) => `webcal://${FEED}?token=${token}`;
export const feedHttpsUrl = (token: string) => `https://${FEED}?token=${token}`;

// 기기에 토큰과 "이 주소를 캘린더에 추가했다"를 기억한다 (ADR-0076). 끄기·전체 초기화 뒤 다시 켜도
// 같은 주소라 iPhone의 기존 구독(색 포함)이 이어지고 새 구독이 생기지 않는다. 로그아웃하면 잊는다
const LS = { token: 'schedi.calendar.token', added: 'schedi.calendar.added' };
const ls = (f: () => string | null | void) => {
  try {
    return f() ?? null;
  } catch {
    return null; // 막힌 저장소: 기억하지 못할 뿐 동작은 같다
  }
};
export const calendarToken = () => ls(() => localStorage.getItem(LS.token)) ?? crypto.randomUUID();
export const calendarAdded = (token: string) => ls(() => localStorage.getItem(LS.added)) === token;
export const markCalendarAdded = (token: string) => void ls(() => localStorage.setItem(LS.added, token));
export const forgetCalendar = () => void ls(() => Object.values(LS).forEach((k) => localStorage.removeItem(k)));

export async function syncCalendar(token: string, ics: string) {
  ls(() => localStorage.setItem(LS.token, token));
  const res = await fetch(`https://${FEED}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token, ics }) });
  return res.ok;
}

export async function deleteCalendar(token: string) {
  await fetch(`https://${FEED}`, { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }) });
}
