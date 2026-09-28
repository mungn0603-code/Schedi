// LLM 착수 프롬프트 (ADR-0024). 빈 항목은 줄째 뺀다
export function startPrompt(fields: [label: string, value: string | undefined][], request: string): string {
  return [...fields.filter(([, v]) => v?.trim()).map(([k, v]) => `${k}: ${v!.trim()}`), request].join('\n');
}

// ponytail: URL 길이 기준 2000자는 [가정]. 넘으면 미리 채우기 없이 첫 화면만 연다 (프롬프트는 복사돼 있음)
export const MAX_URL = 2000;
const CHATGPT = 'https://chatgpt.com/';
export function chatGptUrl(prompt: string): string {
  const u = `${CHATGPT}?q=${encodeURIComponent(prompt)}`;
  return u.length <= MAX_URL ? u : CHATGPT;
}
export const CLAUDE_URL = 'https://claude.ai/new';
