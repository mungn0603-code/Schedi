import { format, parseISO } from 'date-fns';
import { addDays, eachDay, periodOf } from '../domain/date';
import { cleanGroupPlan, type GroupDraft } from '../domain/groupPlan';
import { cleanHabitDraft, type HabitDraft } from '../domain/habitDraft';
import { cleanRecap, type RecapAi, type WeekRecap } from '../domain/recap';
import { cleanSteps } from '../domain/steps';
import { cleanVacation, type VacationDraft } from '../domain/vacationDraft';
import type { Settings } from '../domain/types';

// AI 기능 공통 (ADR-0014). 에이전트 탭은 지시 → 승인 → 실행 함수 호출 (ADR-0062, ADR-0064). 키는 사용자가 기기에 넣은 본인 키
// 과부하(503)·사용량 초과·시간 초과면 다음 모델로, 다 실패하면 잠시 뒤 한 바퀴 더 (ADR-0020). 모두 무료 등급 Stable 모델
// 설정의 모델(ADR-0038)을 먼저 쓰고 나머지는 대체용
const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'];
export const DEFAULT_MODEL = MODELS[0];
// 설정에서 고르는 모델 (ADR-0049). Pro는 무료 등급이 없어 대체 목록에 넣지 않는다
export const MODEL_CHOICES = [
  { id: 'gemini-3.1-pro-preview', label: 'ai.modelPro' },
  { id: 'gemini-3.8-flash', label: 'ai.modelFlash' },
  { id: DEFAULT_MODEL, label: 'ai.modelFlashLite' },
];
const ROUNDS = 2;
const RETRY_DELAY_MS = 2000;
const TIMEOUT_MS = 15_000; // 과부하 때 503이 50초 뒤에 오기도 해서 끊고 넘긴다
export const MAX_INPUT = 2000;
// 로컬 개발 전용 키 (.env.local). 배포 빌드에서는 DEV가 false라 값이 번들에 들어가지 않는다 (ADR-0014)
export const DEV_KEY: string | undefined = import.meta.env.DEV ? import.meta.env.VITE_GEMINI_API_KEY : undefined;

export type AgentError = 'key' | 'network' | 'quota' | 'busy' | 'failed';

// AI 호출에 필요한 값. 키가 없으면 null → AI 버튼 비활성
export interface Ai {
  key: string;
  model?: string;
}
export const aiOf = (s: Settings): Ai | null => {
  const key = s.geminiApiKey || DEV_KEY;
  return key ? { key, model: s.aiModel?.trim() || undefined } : null;
};

const SCHEMA = {
  type: 'object',
  properties: {
    todos: {
      type: 'array', // maxItems는 넣지 않는다: 필드가 늘자 400 INVALID_ARGUMENT. 개수는 cleanTodos가 자른다
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: '짧은 할 일 이름. 날짜 표현과 "~해야 해" 같은 말끝은 뺀다' },
          date: { type: 'string', description: '마감일 YYYY-MM-DD' },
          start: { type: 'string', description: '시작일 YYYY-MM-DD. "~부터 ~까지"처럼 시작 시점을 분명히 말했을 때만' },
          days: { type: 'array', items: { type: 'integer' }, description: '반복 요일 (0=일, 1=월 … 6=토). 매일이면 0~6 전부. 반복이 아니면 넣지 않는다' },
          until: { type: 'string', description: '반복 종료일 YYYY-MM-DD. "~까지"가 있을 때만' },
          time: { type: 'string', description: '시각 HH:MM (24시간). 반복이면 시작 시각, 한 번이면 약속 시각 또는 마감 시각. 시각이 있을 때만' },
          meeting: { type: 'boolean', description: '반복이 아니고 time이 있을 때: 그 시각에 시작하는 약속·미팅·수업이면 true, "~까지" 끝내야 하는 마감이면 false' },
          summary: { type: 'string', description: '한 문장 요약. 세부 내용이 없으면 넣지 않는다' },
          details: { type: 'array', items: { type: 'string' }, description: '원문 세부 정보를 한 줄에 하나씩 빠짐없이. 날짜가 있는 줄을 먼저 날짜순으로. 없으면 넣지 않는다' },
          routine: { type: 'boolean', description: '반복일 때: 스스로 하려는 습관·다짐이면 true, 수업·교육·출근처럼 정해진 주기 일정이면 false' },
        },
        required: ['name', 'date'],
      },
    },
  },
  required: ['todos'],
};

// 모델이 요일·주 계산을 틀리지 않게 달력을 직접 준다
export function calendar(today: string, weekStartsOn: number) {
  const week = periodOf(today, 'week', weekStartsOn);
  const next = { start: addDays(week.start, 7), end: addDays(week.end, 7) };
  const days = [...eachDay(week.start, addDays(week.end, 14))].map((d) => `${d} ${format(parseISO(d), 'EEE')}`);
  return [
    `이번 주: ${week.start} ~ ${week.end}. 다음 주: ${next.start} ~ ${next.end}.`,
    `달력: ${days.join(', ')}`,
  ].join('\n');
}

// 할 일 정리 규칙 (ADR-0015, ADR-0033, ADR-0051, ADR-0052). 에이전트의 add_todos에 쓴다 (ADR-0062)
export const todoRules = (fallback: string) => [
  `- "다음 주 X요일"은 반드시 다음 주 범위 안의 X요일. 날짜는 위 달력에서 고른다.`,
  `- 이름은 입력한 언어 그대로, 짧은 명사형으로 정돈한다 (예: "내일 은행 가야 해" → "은행 가기").`,
  `- date는 마감일(그날까지 할 일, 또는 그날 하는 일). 날짜 표현(내일, 금요일까지, 다음 주 화요일, 3일 뒤, 10/3 등)은 오늘 기준 실제 날짜로 바꾼다. 요일만 있으면 오늘 포함 가장 가까운 그 요일.`,
  `- start는 "10/7부터 10/9까지"처럼 시작 시점을 분명히 말했을 때만 넣는다. "금요일까지", "10/9에"처럼 날짜가 하나면 start를 넣지 않는다 (오늘을 시작일로 넣지 않는다).`,
  `- 날짜가 없으면 ${fallback}.`,
  `- "매일", "매주 화, 목", "토요일마다"처럼 반복하는 일이면 days에 요일 번호를 넣고 이름에서 반복 표현은 뺀다. "~까지"는 until, 시작 시점은 start, 시각은 time(시작 시각). date에는 until(없으면 오늘)을 넣는다.`,
  `- 반복이면 routine을 판단한다. 운동·물 마시기·일찍 자기처럼 스스로 하려는 습관이나 다짐이면 true, 수업·교육·강의·출근처럼 밖에서 정해진 주기 일정이면 false.`,
  `- 반복이 아닌 일에 시각이 있으면 time에 넣고 meeting을 판단한다. "3시 미팅", "저녁 7시 약속"처럼 그 시각에 시작하는 일이면 true, "6시까지 제출"처럼 그때까지 끝내야 하면 false.`,
  `- "7~10시"처럼 오전·오후가 없는 시각은 일의 성격으로 판단한다 (예: 퇴근 후 교육은 19:00).`,
  `- name은 행에 보일 짧은 제목. summary는 그 일의 한 문장 요약. details에는 원문의 세부 정보(날짜별 할 일, 시간, 장소, 준비물, 누구와, 하기로 한 것)를 요약하지 말고 한 줄에 하나씩 빠짐없이 적는다. 제목만으로 충분하면 summary와 details를 넣지 않는다.`,
  `- summary·details 안의 날짜는 실제 날짜로 바꿔 "M/D(요일)" 형식으로 쓴다 (예: 10/7(수), 10/7(수) 18:00, 10/7(수) 19:00–21:00, 10/7(수) ~ 10/9(금)). 요일은 입력한 언어로. 올해가 아니면 연도를 앞에 붙인다 (예: 2027/1/5(화)).`,
  `- 할 일이 아닌 말(감정, 인사)은 빼고, 같은 일은 한 번만.`,
];

// 에이전트 (ADR-0062, ADR-0064): 앱 기능을 함수로 알려 주고 모델이 고르게 한다. 조회는 앱이 바로 계산, 바꾸기는 승인 목록
const ID = { type: 'string', description: 'get_schedule·get_routines 결과의 id' };
const DATE = { type: 'string', description: 'YYYY-MM-DD' };
const NONE = { type: 'object', properties: {} };
export const TOOLS = [
  {
    functionDeclarations: [
      {
        name: 'get_schedule',
        description: '기간 안의 일정(한 번짜리 할 일·주기 일정)과 상태를 본다. 시작이 오늘 이하이면 못 끝낸 지난 할 일도 온다. 최대 31일',
        parameters: { type: 'object', properties: { start: DATE, end: DATE }, required: ['start', 'end'] },
      },
      { name: 'get_routines', description: '루틴 목록: 요일, 시각, 목표, 오늘 상태, 연속 횟수, 달성률(%)', parameters: NONE },
      { name: 'get_recap', description: '지난주 시작일부터 오늘까지의 회고 숫자: 루틴별 달성, 요일별 건너뜀, 일정 완료·놓침·남음, 놓친 할 일', parameters: NONE },
      {
        name: 'add_todos',
        description: '할 일·주기 일정·루틴(체크형)을 추가한다. 사용자가 확인 카드에서 눌러야 저장된다',
        parameters: { type: 'object', properties: { todos: SCHEMA.properties.todos }, required: ['todos'] },
      },
      {
        name: 'complete',
        description: '할 일이나 오늘 루틴을 완료로 체크한다. 사용자 확인 후 저장',
        parameters: { type: 'object', properties: { ids: { type: 'array', items: ID } }, required: ['ids'] },
      },
      {
        name: 'postpone',
        description: '한 번짜리 할 일의 마감일을 옮긴다. 사용자 확인 후 저장',
        parameters: { type: 'object', properties: { id: ID, date: { ...DATE, description: '새 마감일 YYYY-MM-DD (오늘 이후)' } }, required: ['id', 'date'] },
      },
      {
        name: 'break_down',
        description: '일정 하나를 바로 시작할 수 있는 작은 단계 3~6개로 나눠 메모에 붙인다. 사용자 확인 후 저장',
        parameters: {
          type: 'object',
          properties: { id: ID, steps: { type: 'array', items: { type: 'string' }, description: '하는 순서대로, 한 단계는 20자 안팎. 번호·글머리표 없이' } },
          required: ['id', 'steps'],
        },
      },
      {
        name: 'add_vacation',
        description: '쉬는 기간(휴가·여행·방학)을 추가한다. 그 기간 루틴은 건너뜀으로 처리된다. 사용자 확인 후 저장',
        parameters: { type: 'object', properties: { start: DATE, end: { ...DATE, description: '마지막 날 YYYY-MM-DD (포함)' } }, required: ['start', 'end'] },
      },
      // 기록·편집·정리·루틴 (ADR-0063). 전부 사용자 확인 후 저장
      { name: 'get_vacations', description: '등록된 휴가 목록(id, 시작, 끝)', parameters: NONE },
      {
        name: 'delete_vacation',
        description: '휴가 하나를 지운다. 사용자 확인 후 저장',
        parameters: { type: 'object', properties: { id: { type: 'string', description: 'get_vacations 결과의 id' } }, required: ['id'] },
      },
      {
        name: 'skip',
        description: '아픔 등 사정으로 그날 루틴·일정을 건너뛴다(실패로 치지 않음). 사용자 확인 후 저장',
        parameters: { type: 'object', properties: { id: ID, date: { ...DATE, description: 'YYYY-MM-DD. 없으면 오늘. 앞날은 안 됨' }, note: { type: 'string', description: '건너뛴 사유. 말했을 때만' } }, required: ['id'] },
      },
      {
        name: 'unskip',
        description: '건너뛰기를 취소한다. 사용자 확인 후 저장',
        parameters: { type: 'object', properties: { id: ID, date: { ...DATE, description: 'YYYY-MM-DD. 없으면 오늘' } }, required: ['id'] },
      },
      {
        name: 'undo',
        description: '완료를 취소한다: 그날 기록과 건너뛰기 표시를 지운다(할 일은 기록 전부). 사용자 확인 후 저장',
        parameters: { type: 'object', properties: { id: ID, date: { ...DATE, description: 'YYYY-MM-DD. 없으면 오늘' } }, required: ['id'] },
      },
      {
        name: 'log_value',
        description: '횟수·분 같은 양을 기록에 더한다(예: 물 3잔, 독서 20분). 체크형은 complete를 쓴다. 사용자 확인 후 저장',
        parameters: { type: 'object', properties: { id: ID, value: { type: 'number', description: '더할 양. 목표 단위로' }, date: { ...DATE, description: 'YYYY-MM-DD. 없으면 오늘' } }, required: ['id', 'value'] },
      },
      {
        name: 'edit',
        description: '이름을 바꾼다. 한 번짜리 할 일은 마감일·시작일·시각·미팅 여부도. 루틴 요일·시각·목표는 change_routine. 바꿀 값만 넣는다. 사용자 확인 후 저장',
        parameters: {
          type: 'object',
          properties: {
            id: ID,
            name: { type: 'string' },
            date: { ...DATE, description: '새 마감일 YYYY-MM-DD' },
            start: { ...DATE, description: '새 시작일 YYYY-MM-DD' },
            time: { type: 'string', description: '새 시각 HH:MM. 빈 문자열이면 시각 빼기' },
            meeting: { type: 'boolean', description: '그 시각에 시작하는 약속이면 true, 그때까지 끝낼 마감이면 false' },
          },
          required: ['id'],
        },
      },
      {
        name: 'add_memo',
        description: '메모 끝에 한 줄을 덧붙인다(메모 내용은 볼 수 없다). 사용자 확인 후 저장',
        parameters: { type: 'object', properties: { id: ID, text: { type: 'string' } }, required: ['id', 'text'] },
      },
      {
        name: 'check_step',
        description: '메모 안 단계의 체크를 켜거나 끈다. 사용자가 말한 단계 이름을 그대로 넣으면 앱이 찾는다. 사용자 확인 후 저장',
        parameters: { type: 'object', properties: { id: ID, step: { type: 'string', description: '단계 이름' } }, required: ['id', 'step'] },
      },
      { name: 'delete', description: '일정·루틴을 기록째 지운다. 되돌릴 수 없다. 사용자 확인 후 저장', parameters: { type: 'object', properties: { id: ID }, required: ['id'] } },
      {
        name: 'archive',
        description: '목록에서 숨긴다(기록은 남음). archived false면 보관을 푼다(get_routines의 archived 목록 id). 사용자 확인 후 저장',
        parameters: { type: 'object', properties: { id: ID, archived: { type: 'boolean' } }, required: ['id'] },
      },
      { name: 'duplicate', description: '일정·루틴을 복제한다. 사용자 확인 후 저장', parameters: { type: 'object', properties: { id: ID }, required: ['id'] } },
      {
        name: 'change_routine',
        description: '반복 항목의 요일·알림 시각·하루 목표를 오늘부터 바꾼다(지난 기록 판정은 그대로). 바꿀 값만 넣는다. 사용자 확인 후 저장',
        parameters: {
          type: 'object',
          properties: {
            id: ID,
            days: { type: 'array', items: { type: 'integer' }, description: '새 요일 전체 (0=일 … 6=토). 매일이면 0~6' },
            time: { type: 'string', description: '새 알림 시각 HH:MM' },
            goal: { type: 'integer', description: '새 하루 목표값 (체크형은 바꿀 수 없음)' },
          },
          required: ['id'],
        },
      },
    ],
  },
];

function agentSystem({ today, weekStartsOn, lang, nickname, context }: ChatInput) {
  const say = lang === 'ko' ? '한국어' : 'English';
  return [
    `너는 일정·루틴 앱 Schedi의 실행 에이전트다. 사용자의 지시를 앱 작업(함수 호출)으로 바꾼다. 대화하지 않는다.${nickname ? ` 사용자 이름은 "${nickname}"이다.` : ''}`,
    `오늘은 ${today} (${format(parseISO(today), 'EEEE')})이다.`,
    calendar(today, weekStartsOn),
    '- 지시에 여러 일이 섞여 있으면 문장·절 단위로 나눠 하나도 빠뜨리지 않고 각각 맞는 함수로 바꾼다 (예: "치과 금요일로 미루고 은행은 다녀왔어, 내일 3시 회의 추가" → postpone, complete, add_todos). 필요한 바꾸기 함수를 한 응답에서 전부 부른다. 앱이 목록으로 보여 주고 사용자가 승인하면 실행한다.',
    '- 일부 지시에 조회가 필요하면 조회 함수와 나머지 바꾸기 함수를 함께 부르고, 조회 결과가 오면 남은 것만 부른다. 응답이 queued인 함수는 다시 부르지 않는다.',
    '- 아래 [지금 기록]에 오늘부터 6일 뒤까지의 일정과 루틴이 있다. 다른 기간은 get_schedule, 휴가는 get_vacations, 회고는 get_recap으로 id를 찾는다.',
    '- id는 [지금 기록]이나 조회 결과에 나온 것만 쓴다. 되묻지 않는다. 같은 이름이 여럿이면 가장 가까운 날짜를 고른다.',
    `- 바꿀 것이 없는 지시(조회·요약·질문)거나 앱으로 할 수 없는 일이면 함수 없이 ${say} 한두 문장으로 결과만 말한다. 목록은 줄마다 "· ", 날짜는 "M/D(요일)", 마크다운 금지.`,
    '- D-day·남은 날은 기록의 dday(0 = 오늘 마감, 음수 = 지남)를 그대로 쓴다.',
    '- 함수를 부를 때는 글을 쓰지 않는다. 함수 이름이나 인자를 글·JSON·코드 블록으로 쓰지 않는다. 반드시 함수 호출로 한다.',
    '',
    '[add_todos 규칙]',
    ...todoRules(today),
    '',
    `[지금 기록] ${JSON.stringify(context)}`,
  ].join('\n');
}

export interface ChatInput {
  contents: unknown[];
  today: string;
  weekStartsOn: number;
  lang: string;
  nickname?: string;
  force?: string | true; // 이 함수를 반드시 부르게 한다 (튜토리얼). true면 아무 함수나 반드시 (ADR-0073)
  context: unknown; // 오늘~6일 뒤 일정·루틴. 조회 요청 한 번을 줄인다 (ADR-0063)
}

// 응답 parts를 그대로 돌려준다 (thoughtSignature를 지켜 다음 요청에 다시 보낸다). 비면 'failed'
export async function chat(ai: Ai, x: ChatInput): Promise<Record<string, unknown>[]> {
  const json = await post(ai, {
    systemInstruction: { parts: [{ text: agentSystem(x) }] },
    contents: x.contents,
    tools: TOOLS,
    ...(x.force ? { toolConfig: { functionCallingConfig: { mode: 'ANY', ...(x.force === true ? {} : { allowedFunctionNames: [x.force] }) } } } : {}),
  }, true);
  const parts = json?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts) || !parts.length) throw 'failed' satisfies AgentError;
  return parts;
}

// 한 일 분류 (ADR-0028). 이름만 보낸다. 이미 쓰던 카테고리 이름을 주어 같은 이름을 다시 쓰게 한다
const CATEGORY_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: { i: { type: 'integer' }, category: { type: 'string', description: '짧은 카테고리 이름 (2~6자)' } },
        required: ['i', 'category'],
      },
    },
  },
  required: ['items'],
};

export async function classifyTodos(ai: Ai, names: string[], known: string[]): Promise<unknown> {
  const prompt = [
    '아래 한 일 목록을 성격이 비슷한 것끼리 카테고리로 나눠라. 예: 과제, 구매, 수업, 교육·행사, 예약·방문(미용실·병원), 집안일, 운동.',
    known.length ? `이미 쓰는 카테고리: ${known.join(', ')}. 맞는 것이 있으면 이 이름을 그대로 쓴다.` : '',
    '- 카테고리 이름은 입력 언어로, 2~6자 명사. 너무 잘게 나누지 않는다.',
    '- 모든 항목에 번호 i와 category를 준다.',
    '',
    ...names.map((n, i) => `${i}: ${n}`),
  ].join('\n');
  return ((await generate(ai, prompt, CATEGORY_SCHEMA)) as { items?: unknown })?.items;
}

// 루틴 추천 (ADR-0032). 지금 루틴 이름과 최근 한 일 이름만 보낸다. 응답은 cleanSuggestions로 거른다
const SUGGEST_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: '짧은 루틴 이름 (명사형)' },
          icon: { type: 'string', description: '이모지 1개' },
          days: { type: 'array', items: { type: 'integer' }, description: '요일 (0=일 … 6=토). 매일이면 0~6' },
          unit: { type: 'string', enum: ['check', 'count', 'minutes'] },
          value: { type: 'integer', description: 'count·minutes일 때 하루 목표' },
          reason: { type: 'string', description: '추천 이유 한 문장' },
        },
        required: ['name', 'icon', 'days', 'unit'],
      },
    },
  },
  required: ['items'],
};

export async function suggestRoutines(ai: Ai, routines: string[], recent: string[]): Promise<unknown> {
  const prompt = [
    '사용자에게 새로 시작하면 좋을 루틴(스스로 꾸준히 하는 습관)을 5~8개 추천하라.',
    `지금 하는 루틴: ${routines.join(', ') || '없음'}`,
    `최근 한 일: ${recent.join(', ') || '없음'}`,
    '- 지금 루틴과 겹치지 않게, 최근 한 일(공부·과제·수업 등)을 보고 생활에 맞게 고른다.',
    '- 처음부터 무리하지 않는 작은 목표로. 이름은 한국어 명사형 (예: "스트레칭", "영어 단어 20개").',
    '- 이유는 사용자의 루틴·한 일과 연결해 한 문장으로.',
  ].join('\n');
  return ((await generate(ai, prompt, SUGGEST_SCHEMA)) as { items?: unknown })?.items;
}

// AI A: 문장 하나를 루틴 초안으로 (ADR-0038). 이름이 없거나 형식이 틀리면 'failed'
const DRAFT_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string', description: '짧은 루틴 이름 (명사형). 요일·시각·분량 표현은 뺀다' },
    days: { type: 'array', items: { type: 'integer' }, description: '반복 요일 (0=일, 1=월 … 6=토). 평일이면 1~5, 매일이거나 요일이 없으면 0~6 전부' },
    time: { type: 'string', description: '알림 시각 HH:MM (24시간). 시각이 있을 때만' },
    unit: { type: 'string', enum: ['check', 'count', 'minutes'], description: '분량이 없으면 check, 횟수·개수면 count, 시간이면 minutes' },
    value: { type: 'integer', description: 'count·minutes의 하루 목표. 시간은 분으로 (1시간 → 60)' },
  },
  required: ['name', 'days', 'unit'],
};

export async function draftHabit(ai: Ai, text: string): Promise<HabitDraft> {
  const prompt = [
    '아래 문장을 매일 또는 특정 요일에 반복하는 루틴 하나로 정리하라.',
    '- 이름은 입력 언어 그대로 짧은 명사형 (예: "평일 아침 7시 반 러닝 30분" → "러닝").',
    '- "아침/오전"은 오전, "저녁/밤"은 오후로 시각을 24시간으로 바꾼다. "반"은 30분.',
    '',
    text.slice(0, MAX_INPUT),
  ].join('\n');
  const d = cleanHabitDraft(await generate(ai, prompt, DRAFT_SCHEMA));
  if (!d) throw 'failed' satisfies AgentError;
  return d;
}

// 문장으로 휴가 기간 채우기 (ADR-0042). 보내는 것은 그 문장과 오늘 날짜·달력뿐
const VACATION_SCHEMA = {
  type: 'object',
  properties: {
    start: { type: 'string', description: '시작일 YYYY-MM-DD' },
    end: { type: 'string', description: '마지막 날 YYYY-MM-DD (그날 포함)' },
  },
  required: ['start', 'end'],
};

export async function draftVacation(ai: Ai, text: string, today: string, weekStartsOn: number): Promise<VacationDraft> {
  const prompt = [
    `오늘은 ${today} (${format(parseISO(today), 'EEEE')})이다. 아래 문장에서 쉬는 기간(휴가·여행·방학 등)의 시작일과 마지막 날을 뽑아라.`,
    calendar(today, weekStartsOn),
    '- "다음 주 X요일"은 반드시 다음 주 범위 안의 X요일. 날짜는 위 달력에서 고른다.',
    '- 하루만 있으면 start와 end가 같다. "3일간"처럼 기간만 있으면 시작일부터 센다.',
    '',
    text.slice(0, MAX_INPUT),
  ].join('\n');
  const v = cleanVacation(await generate(ai, prompt, VACATION_SCHEMA));
  if (!v) throw 'failed' satisfies AgentError;
  return v;
}

// 할 일을 작은 단계로 나누기 (ADR-0057). 보내는 것은 그 일정의 이름과 메모뿐
const STEPS_SCHEMA = {
  type: 'object',
  properties: { steps: { type: 'array', items: { type: 'string' }, description: '바로 시작할 수 있는 작은 단계. 3~6개, 한 줄에 하나' } },
  required: ['steps'],
};

export async function breakDown(ai: Ai, name: string, memo: string, lang: string): Promise<string[]> {
  const prompt = [
    '아래 할 일을 바로 시작할 수 있는 작은 단계 3~6개로 나눠라. 하는 순서대로.',
    `- ${lang === 'ko' ? '한국어' : 'English'}로, 한 단계는 20자 안팎의 짧은 말 (예: "자료 3개 찾기", "목차 잡기").`,
    '- 메모에 이미 있는 단계("· "나 "✓ "로 시작하는 줄)와 겹치지 않게. 번호나 글머리표는 붙이지 않는다.',
    '',
    `할 일: ${name}`,
    `메모: ${memo.slice(0, MAX_INPUT) || '없음'}`,
  ].join('\n');
  const steps = cleanSteps(((await generate(ai, prompt, STEPS_SCHEMA)) as { steps?: unknown })?.steps, memo);
  if (!steps) throw 'failed' satisfies AgentError;
  return steps;
}

// 회고 (ADR-0039, ADR-0059). 숫자는 코드가 계산한 값만 주고 AI는 분석·활동 방향·제안만 한다. 루틴·놓친 할 일의 이름이 간다
const RECAP_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'array', items: { type: 'string' }, description: '기록 분석. 3줄 이내, 한 줄에 한 문장' },
    directions: { type: 'array', items: { type: 'string' }, description: '앞으로 한 주의 활동 방향. 3줄 이내, 한 줄에 한 가지 행동' },
    suggestions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          h: { type: 'integer', description: '대상 루틴 번호. 루틴을 바꿀 때만' },
          t: { type: 'integer', description: '대상 놓친 할 일 번호. 할 일을 미룰 때만 (h와 함께 쓰지 않는다)' },
          in: { type: 'integer', description: 't와 함께: 오늘부터 며칠 뒤로 마감을 미룰지 (1~7)' },
          days: { type: 'array', items: { type: 'integer' }, description: '바꿀 요일 전체 (0=일 … 6=토). 요일을 바꿀 때만' },
          time: { type: 'string', description: '바꿀 알림 시각 HH:MM. 시각을 바꿀 때만' },
          goal: { type: 'integer', description: '바꿀 하루 목표값. 목표를 바꿀 때만' },
          reason: { type: 'string', description: '근거 한 문장. 주어진 숫자·사유를 인용' },
        },
        required: ['reason'],
      },
    },
  },
  required: ['summary', 'directions', 'suggestions'],
};

const UNIT_KO: Record<WeekRecap['habits'][number]['unit'], string> = { check: '회(체크)', count: '회', minutes: '분', hours: '시간', custom: '' };

export async function recapWeek(ai: Ai, recap: WeekRecap, lang: string): Promise<RecapAi> {
  const dow = ['일', '월', '화', '수', '목', '금', '토'];
  const lines = recap.habits.map((h, i) => {
    const days = h.rule.kind === 'daily' ? '매일' : h.rule.kind === 'weekdays' ? h.rule.days.map((d) => dow[d]).join('') : `매월 ${h.rule.days.join(',')}일`;
    const skips = h.skipsByDow.flatMap((n, d) => (n ? [`${dow[d]} ${n}회`] : [])).join(', ');
    return [
      `${i}: ${h.name}`,
      `요일 ${days}${h.time ? `, 시각 ${h.time}` : ''}, 목표 ${h.goal}${UNIT_KO[h.unit]}`,
      `달성 ${h.done}/${h.total}${h.rate === null ? '' : ` (${Math.round(h.rate * 100)}%)`}`,
      skips && `건너뜀 ${skips}`,
      h.notes.length && `건너뛴 사유: ${h.notes.join(' / ')}`,
    ].filter(Boolean).join(' | ');
  });
  const say = lang === 'ko' ? '한국어' : 'English';
  const prompt = [
    `지난주부터 오늘까지(${recap.start} ~ ${recap.end})의 기록이다. 숫자는 이미 계산되어 있으니 새로 계산하지 말고 그대로 인용하라.`,
    `- summary: ${say}로 3줄 이내. 잘한 점과 모자랐던 점을 숫자를 들어 분석한다.`,
    `- directions: ${say}로 3줄 이내. 다음 한 주에 무엇에 집중하고 무엇을 줄일지, 바로 할 수 있는 행동으로.`,
    '- suggestions: 기록에 근거가 있을 때만. 루틴은 h와 함께 요일·시각·목표 변경(특정 요일에 자주 건너뛰면 그 요일 빼기, 달성률이 낮으면 목표 낮추기, 사유가 시간 문제면 시각 옮기기). 놓친 할 일은 t와 in으로 마감을 1~7일 뒤로 미루기(급해 보이는 것은 가깝게, 여러 개면 날을 나눠서). 근거가 없으면 빈 배열.',
    `- reason도 ${say}로 한 문장.`,
    '',
    '[루틴]',
    ...(lines.length ? lines : ['없음']),
    '',
    `[일정] 완료 ${recap.todos.done} · 놓침 ${recap.todos.missed} · 남음 ${recap.todos.upcoming}`,
    '[놓친 할 일]',
    ...(recap.overdue.length ? recap.overdue.map((x, i) => `${i}: ${x.name} | 마감 ${x.end}`) : ['없음']),
  ].join('\n');
  const r = cleanRecap(await generate(ai, prompt, RECAP_SCHEMA), recap);
  if (!r) throw 'failed' satisfies AgentError;
  return r;
}

// AI B: 그룹 정리 제안 (ADR-0039). 루틴 이름·요일·시각만 보낸다
const GROUP_SCHEMA = {
  type: 'object',
  properties: {
    groups: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: '짧은 그룹 이름 (예: 아침, 운동, 자기 전)' },
          items: { type: 'array', items: { type: 'integer' }, description: '이 그룹에 넣을 루틴 번호' },
        },
        required: ['name', 'items'],
      },
    },
  },
  required: ['groups'],
};

export interface GroupInput {
  id: string;
  name: string;
  days: number[] | 'daily';
  time?: string;
}

export async function suggestGroups(ai: Ai, routines: GroupInput[], lang: string): Promise<GroupDraft[]> {
  const prompt = [
    '아래 루틴을 2~6개 그룹으로 묶어라. 하는 시간대(아침·저녁)나 성격(운동·공부·건강)이 비슷한 것끼리.',
    `- 그룹 이름은 ${lang === 'ko' ? '한국어' : 'English'} 2~8자. 모든 루틴을 정확히 한 그룹에 넣는다.`,
    '',
    ...routines.map((r, i) => `${i}: ${r.name} | ${r.days === 'daily' ? 'daily' : `days ${r.days.join(',')}`}${r.time ? ` | ${r.time}` : ''}`),
  ].join('\n');
  const plan = cleanGroupPlan(await generate(ai, prompt, GROUP_SCHEMA), routines.map((r) => r.id));
  if (!plan) throw 'failed' satisfies AgentError;
  return plan;
}

// 구조화 응답: 답 글을 JSON으로 읽는다
async function generate(ai: Ai, prompt: string, schema: object): Promise<unknown> {
  const json = await post(ai, {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema },
  });
  try {
    return JSON.parse(json.candidates[0].content.parts[0].text);
  } catch {
    throw 'failed' satisfies AgentError;
  }
}

// 과부하·사용량 초과·시간 초과면 다음 모델로, 다 실패하면 잠시 뒤 한 바퀴 더 (ADR-0020). 응답 JSON 전체를 돌려준다
// fast: 생각 단계를 low로 (ADR-0063, ADR-0072). Flash·Pro는 기본이 medium~high라 느려서 내리고, 3.5 Flash-Lite는 기본 minimal이 여러 지시를 놓쳐서 올린다
// ponytail: 3.1 Flash-Lite는 thinkingLevel 지원이 문서에 없어 보내지 않는다(400이면 대체가 끊긴다). 확인되면 조건을 뺀다
async function post({ key: apiKey, model: first }: Ai, request: object, fast = false): Promise<any> {
  const models = [first ?? DEFAULT_MODEL, ...MODELS.filter((m) => m !== (first ?? DEFAULT_MODEL))];
  const bodyFor = (model: string) =>
    JSON.stringify(fast && model !== 'gemini-3.1-flash-lite' ? { ...request, generationConfig: { thinkingConfig: { thinkingLevel: 'low' } } } : request);
  let err: AgentError = 'failed';
  const tries = Array.from({ length: ROUNDS }, () => models).flat();
  for (const [i, model] of tries.entries()) {
    if (i === models.length) await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
    let res: Response;
    try {
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
        body: bodyFor(model),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (e) {
      if (!navigator.onLine) throw 'network' satisfies AgentError;
      err = (e as Error).name === 'TimeoutError' ? 'busy' : 'network';
      continue;
    }
    if (res.status === 401 || res.status === 403) throw 'key' satisfies AgentError;
    if (res.status === 400 && (await res.text()).includes('API_KEY')) throw 'key' satisfies AgentError; // 잘못된 키는 400 API_KEY_INVALID
    if (res.status === 429 || res.status >= 500) {
      err = res.status === 429 ? 'quota' : 'busy';
      continue;
    }
    if (!res.ok) throw 'failed' satisfies AgentError;
    try {
      return await res.json();
    } catch {
      throw 'failed' satisfies AgentError;
    }
  }
  throw err;
}
