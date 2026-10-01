export type HabitType = 'good' | 'bad' | 'todo';
export type GoalInterval = 'day' | 'week' | 'month';
export type GoalUnit = 'check' | 'count' | 'minutes' | 'hours' | 'custom';

export interface Goal {
  value: number;
  unit: GoalUnit;
  customUnitLabel?: string;
  interval: GoalInterval;
}

// timesPerWeek/timesPerMonth는 daily + Goal.interval week/month로 표현 (ADR-0002)
export type RepeatRule =
  | { kind: 'daily' }
  | { kind: 'weekdays'; days: number[] }
  | { kind: 'monthDays'; days: number[] };

export interface RepeatPlan {
  id: string;
  habitId: string;
  effectiveFrom: string;
  rule: RepeatRule;
  goal: Goal;
}

export interface Habit {
  id: string;
  name: string;
  icon: string;
  color: string;
  type: HabitType;
  startsOn: string;
  endsOn?: string;
  mainGroupId?: string;
  secondaryGroupIds: string[];
  streakEnabled: boolean;
  excludeFromDailyProgress: boolean;
  reminder: { enabled: boolean; mode: 'auto' | 'custom'; times: string[] };
  timer?: { intervalAlertMinutes?: number; autoStopAtGoal: boolean; keepScreenOn: boolean };
  order: number;
  archived: boolean;
  createdAt: number;
  templateId?: string; // 추천 템플릿에서 만든 경우 (SPEC 5.10)
  fromTodo?: { on: string; startsOn: string; endsOn?: string }; // 할 일에서 매일 루틴으로 바꾼 날과 원래 기간 (ADR-0022)
  category?: string; // 한 일 AI 분류 결과 (ADR-0028). 색인 없는 선택 필드
  memo?: string; // 일정 메모·요약. 행을 누르면 보인다 (ADR-0034)
  dueTime?: string; // 할 일의 약속·마감 시각 HH:mm. 없으면 마감일 자정까지 (ADR-0052)
  meeting?: true; // dueTime이 약속(미팅) 시작 시각이면 true, 마감 시각이면 없음 (ADR-0052)
  inSchedule?: boolean; // 반복이지만 루틴이 아닌 주기 일정. 일정 쪽에 표시 (ADR-0030)
}

export interface Log {
  id: string;
  habitId: string;
  timestamp: number;
  value: number;
  note?: string;
}

export interface DayMark {
  habitId: string;
  date: string;
  mark: 'skipped' | 'failed'; // failed는 예전 수동 표시. 새로 만들지 않지만 판정에는 반영 (ADR-0036)
  note?: string; // 건너뛸 때 남긴 사유 (ADR-0036)
}

export interface Group {
  id: string;
  name: string;
  order: number;
  collapsed: boolean;
  notificationsEnabled: boolean;
}

export interface Vacation {
  id: string;
  name?: string;
  start: string;
  end: string;
  habitIds: 'all' | string[];
}

// 루틴 목록 정렬 (ADR-0037). progress = 진행률 낮은 것 먼저, doneLast = 끝난 것 아래로
export type SortMode = 'default' | 'progress' | 'doneLast';

export type RowChart = 'none' | 'bar' | 'grid' | 'line';
export type ProgressDisplay = 'fill' | 'fillPercent' | 'off';

export type Category = 'health' | 'exercise' | 'study' | 'mind' | 'sleep' | 'tidy' | 'restraint';
export type TimeOfDay = 'morning' | 'day' | 'evening';
export type Difficulty = 'easy' | 'medium' | 'hard';

export interface RecommendPrefs {
  categories: Category[];
  times: TimeOfDay[];
  difficulty: Difficulty | 'any';
}

export interface Settings {
  language: 'ko' | 'en';
  theme: 'dark' | 'light' | 'system';
  accentColor: string;
  dayStartsAt: string;
  weekStartsOn: number;
  hideCompleted: boolean;
  hideFailed: boolean;
  hideSkipped: boolean;
  sortMode: SortMode;
  collapseDoneGroups: boolean; // 모두 끝난 그룹 자동 접기 (ADR-0037)
  // 일정 페이지 숨기기 (ADR-0045). 루틴 페이지와 따로
  todoHideCompleted: boolean;
  todoHideFailed: boolean;
  todoHideSkipped: boolean;
  statsSectionOrder: string[];
  rowChart: RowChart;
  progressDisplay: ProgressDisplay;
  recommendPrefs: RecommendPrefs;
  pushDeviceId?: string; // 알림을 켠 기기 (ADR-0012)
  calendarToken?: string; // 캘린더 구독 피드 주소의 비밀 토큰 (ADR-0053)
  lastBackupAt?: number;
  geminiApiKey?: string; // AI 기능 공통. 기기에만 저장, 백업 제외 (ADR-0014, ADR-0038)
  aiModel?: string; // 비우면 기본 모델 (ADR-0038)
  lastRecapWeek?: string; // 주간 리캡을 본 주의 시작일 (ADR-0039)
  nickname?: string; // 부를 이름 (ADR-0044)
  tutorialDone?: boolean; // 없으면 기록이 없을 때만 튜토리얼, false = 진행 중·다시 보기 (ADR-0044)
}

// 단축어가 URL로 보낸 기록 (ADR-0025). sleep의 value = 수면 시간(분)
export type EventKind = 'app_open' | 'app_close' | 'sleep';
export interface AppEvent {
  id: string;
  kind: EventKind;
  app?: string;
  ts: number;
  value?: number;
}

export interface Achievement {
  id: string; // `${habitId}:${milestone}`
  habitId: string;
  milestone: number;
  achievedAt: number;
}

export interface TimerState {
  habitId: string;
  startedAt: number | null; // null = 일시정지
  accumulatedMs: number;
  lastAlertAt: number; // 마지막 간격 알림 시점의 경과 ms
}

export type Status = 'completed' | 'missed' | 'failed' | 'skipped' | 'pending';

export interface Ctx {
  dayStartsAt: string;
  weekStartsOn: number;
  today: string; // 논리 날짜
}

export interface HabitData {
  habit: Habit;
  plans: RepeatPlan[];
  logs: Log[];
  marks: DayMark[];
}
