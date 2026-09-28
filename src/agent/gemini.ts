import { format, parseISO } from 'date-fns';
import { addDays, eachDay, periodOf } from '../domain/date';
import { cleanTodos, MAX_TODOS, type ParsedTodo } from '../domain/todoParse';

// 에이전트 탭: 자유 문장을 할 일 목록으로 정리 (ADR-0014). 키는 사용자가 기기에 넣은 본인 키
const MODEL = 'gemini-3.5-flash-lite';
const URL_ = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;
export const MAX_INPUT = 2000;
// 로컬 개발 전용 키 (.env.local). 배포 빌드에서는 DEV가 false라 값이 번들에 들어가지 않는다 (ADR-0014)
export const DEV_KEY: string | undefined = import.meta.env.DEV ? import.meta.env.VITE_GEMINI_API_KEY : undefined;

export type AgentError = 'key' | 'network' | 'quota' | 'failed';

const SCHEMA = {
  type: 'object',
  properties: {
    todos: {
      type: 'array',
      maxItems: MAX_TODOS,
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: '짧은 할 일 이름. 날짜 표현과 "~해야 해" 같은 말끝은 뺀다' },
          date: { type: 'string', description: '마감일 YYYY-MM-DD' },
          start: { type: 'string', description: '시작일 YYYY-MM-DD. 글에 시작 시점이 있을 때만' },
        },
        required: ['name', 'date'],
      },
    },
  },
  required: ['todos'],
};

// 모델이 요일·주 계산을 틀리지 않게 달력을 직접 준다
function calendar(today: string, weekStartsOn: number) {
  const week = periodOf(today, 'week', weekStartsOn);
  const next = { start: addDays(week.start, 7), end: addDays(week.end, 7) };
  const days = [...eachDay(week.start, addDays(week.end, 14))].map((d) => `${d} ${format(parseISO(d), 'EEE')}`);
  return [
    `이번 주: ${week.start} ~ ${week.end}. 다음 주: ${next.start} ~ ${next.end}.`,
    `달력: ${days.join(', ')}`,
  ].join('\n');
}

export async function organizeTodos(
  apiKey: string,
  text: string,
  today: string,
  fallback: string,
  weekStartsOn: number,
): Promise<ParsedTodo[]> {
  const day = format(parseISO(today), 'EEEE');
  const prompt = [
    `오늘은 ${today} (${day})이다. 아래 글에서 사용자가 할 일을 모두 뽑아 목록으로 만들어라.`,
    calendar(today, weekStartsOn),
    `- "다음 주 X요일"은 반드시 다음 주 범위 안의 X요일. 날짜는 위 달력에서 고른다.`,
    `- 이름은 입력한 언어 그대로, 짧은 명사형으로 정돈한다 (예: "내일 은행 가야 해" → "은행 가기").`,
    `- date는 마감일(그날까지 할 일, 또는 그날 하는 일). 날짜 표현(내일, 금요일까지, 다음 주 화요일, 3일 뒤, 10/3 등)은 오늘 기준 실제 날짜로 바꾼다. 요일만 있으면 오늘 포함 가장 가까운 그 요일.`,
    `- "~부터 ~까지"처럼 시작 시점이 있으면 start에 시작일. 없으면 start를 넣지 않는다.`,
    `- 날짜가 없으면 ${fallback}.`,
    `- 할 일이 아닌 말(감정, 인사)은 빼고, 같은 일은 한 번만.`,
    '',
    text.slice(0, MAX_INPUT),
  ].join('\n');

  let res: Response;
  try {
    res = await fetch(URL_, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', responseJsonSchema: SCHEMA },
      }),
    });
  } catch {
    throw 'network' satisfies AgentError;
  }
  if (res.status === 401 || res.status === 403) throw 'key' satisfies AgentError;
  if (res.status === 400 && (await res.text()).includes('API_KEY')) throw 'key' satisfies AgentError; // 잘못된 키는 400 API_KEY_INVALID
  if (res.status === 429) throw 'quota' satisfies AgentError;
  if (!res.ok) throw 'failed' satisfies AgentError;
  try {
    const body = await res.json();
    return cleanTodos(JSON.parse(body.candidates[0].content.parts[0].text).todos, fallback);
  } catch {
    throw 'failed' satisfies AgentError;
  }
}
