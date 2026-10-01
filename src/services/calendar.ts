// 캘린더 구독 피드 (ADR-0053). 앱이 만든 .ics를 올리고, iPhone 캘린더가 webcal 주소로 구독한다
const FEED = 'srxaxmpiwbivtaoybkib.supabase.co/functions/v1/calendar-feed';

export const feedUrl = (token: string) => `webcal://${FEED}?token=${token}`;
export const feedHttpsUrl = (token: string) => `https://${FEED}?token=${token}`;

export async function syncCalendar(token: string, ics: string) {
  const res = await fetch(`https://${FEED}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token, ics }) });
  return res.ok;
}

export async function deleteCalendar(token: string) {
  await fetch(`https://${FEED}`, { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }) });
}
