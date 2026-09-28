import { format, parseISO } from 'date-fns';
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
          date: { type: 'string', description: 'YYYY-MM-DD' },
        },
        required: ['name', 'date'],
      },
    },
  },
  required: ['todos'],
};

export async function organizeTodos(apiKey: string, text: string, today: string, fallback: string): Promise<ParsedTodo[]> {
  const day = format(parseISO(today), 'EEEE');
  const prompt = [
    `오늘은 ${today} (${day})이다. 아래 글에서 사용자가 할 일을 모두 뽑아 목록으로 만들어라.`,
    `- 이름은 입력한 언어 그대로, 짧은 명사형으로 정돈한다 (예: "내일 은행 가야 해" → "은행 가기").`,
    `- 날짜 표현(내일, 금요일까지, 다음 주 화요일, 3일 뒤, 10/3 등)은 오늘 기준 실제 날짜로 바꾼다. 요일만 있으면 오늘 포함 가장 가까운 그 요일.`,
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
