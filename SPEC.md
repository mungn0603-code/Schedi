# SPEC.md: 습관 트래커 PWA 명세

- 작성일: 2026-09-28
- 개정: 2026-09-28 명세 쟁점 반영 (ADR-0002~0008, 사용자 승인)
- 개정: 2026-09-28 Phase 4 추가 기능 (ADR-0009~0011, 사용자 승인)
- 개정: 2026-09-28 Phase 5 메뉴 개편·푸시 알림 (ADR-0012, 사용자 승인)
- 개정: 2026-09-28 Phase 6 할 일 일괄 추가·필터 기본값·보기 스와이프 (ADR-0013, 사용자 승인)
- 개정: 2026-09-28 Phase 7 에이전트 탭·연결된 보기 넘김 (ADR-0014, 사용자 승인)
- 기준: Grit 공식 도움말 센터, App Store 설명·버전 기록(6.0.1), 외부 UI 분석, 사용자 제공 스크린샷
- 표기: [사실] 공식 자료 확인 / [가정] 원본 확인 안 됨, 명세에서 정한 값 / [미확인] 추후 확인 필요

---

## 1. 목표·범위

- 목표: Grit 유료(Premium) 기능을 포함한 핵심 기능을 개인용 웹앱으로 무료 사용
- 원본 무료판 제한(습관 3개, 통계 화면 없음) [사실] → 본 앱은 제한 없음
- 사용자 1명, 단일 기기(iPhone), 언어 `ko`·`en`
- 데이터: 기기 내 IndexedDB. 백업은 JSON 내보내기/가져오기

## 2. 기술 결정

`CLAUDE.md` 2장 참조.

---

## 3. 데이터 모델

```ts
type HabitType = 'good' | 'bad' | 'todo';
type GoalInterval = 'day' | 'week' | 'month';
type GoalUnit = 'check' | 'count' | 'minutes' | 'hours' | 'custom'; // [가정] 원본 전체 단위 목록 미확인

interface Goal {
  value: number;          // check 유형은 1
  unit: GoalUnit;
  customUnitLabel?: string; // unit = 'custom'일 때 (예: 페이지, km)
  interval: GoalInterval;
}

type RepeatRule =
  | { kind: 'daily' }
  | { kind: 'weekdays'; days: number[] }          // 0=일 ~ 6=토. 특정 요일 [사실]
  | { kind: 'monthDays'; days: number[] };         // 월 특정 날짜 [사실]
// "주 N회"·"월 N회"는 daily + Goal { interval: 'week'|'month', value: N } (ADR-0002)

interface RepeatPlan {        // 일정 변경 시 과거 판정 유지 [사실: Repeat Plan]
  id: string;
  habitId: string;
  effectiveFrom: string;      // 논리 날짜 YYYY-MM-DD
  rule: RepeatRule;
  goal: Goal;
}

interface Habit {
  id: string;
  name: string;
  icon: string;               // 아이콘 키
  color: string;              // 팔레트 키
  type: HabitType;
  startsOn: string;           // YYYY-MM-DD
  endsOn?: string;
  mainGroupId?: string;
  secondaryGroupIds: string[];
  streakEnabled: boolean;     // 스트릭 끄기 옵션 [사실]
  excludeFromDailyProgress: boolean; // [사실]
  reminder: { enabled: boolean; mode: 'auto' | 'custom'; times: string[] }; // 4.11 (ADR-0012)
  timer?: { intervalAlertMinutes?: number; autoStopAtGoal: boolean; keepScreenOn: boolean };
  order: number;
  archived: boolean;
  createdAt: number;
  templateId?: string;        // 추천 템플릿에서 만든 경우 (5.10)
}

interface Log {
  id: string;
  habitId: string;
  timestamp: number;          // 기록 순간. 날짜 소속은 조회 시 계산 [사실]
  value: number;
  note?: string;
}

interface DayMark {           // 수동 표시. 키 [habitId+date]
  habitId: string;
  date: string;               // 논리 날짜
  mark: 'skipped' | 'failed';
}

interface Group {
  id: string;
  name: string;
  order: number;
  collapsed: boolean;
  notificationsEnabled: boolean;
}

interface Vacation {
  id: string;
  name?: string;
  start: string;
  end: string;
  habitIds: 'all' | string[]; // [사실]
}

interface Settings {
  language: 'ko' | 'en';
  theme: 'dark' | 'light' | 'system';
  accentColor: string;
  dayStartsAt: string;        // 'HH:mm', 기본 '04:00' [사실]
  weekStartsOn: number;       // 0~6
  hideCompleted: boolean;
  hideFailed: boolean;
  hideSkipped: boolean;
  statsSectionOrder: string[];
  rowChart: 'none' | 'bar' | 'grid' | 'line'; // 행 미니 차트, 전역 (ADR-0008)
  progressDisplay: 'fill' | 'fillPercent' | 'off'; // 행 진행률 보기 (5.6)
  recommendPrefs: {           // 추천 맞춤 (5.10)
    categories: ('health' | 'exercise' | 'study' | 'mind' | 'sleep' | 'tidy' | 'restraint')[];
    times: ('morning' | 'day' | 'evening')[];
    difficulty: 'easy' | 'medium' | 'hard' | 'any';
  };
  pushDeviceId?: string;      // 알림을 켠 기기의 무작위 UUID (ADR-0012)
  lastBackupAt?: number;
}
```

---

## 4. 도메인 규칙

### 4.1 논리 날짜 [사실]

- 하루 경계는 자정이 아니라 `dayStartsAt`. 기본 04:00
- `logicalDate(ts) = (로컬 시각 − dayStartsAt)의 날짜`. ms가 아닌 로컬 벽시계 시각 기준으로 뺀다
- 예: 04:00 설정, 6/2 02:00 기록 → 6/1 소속
- 설정 변경은 기존 기록의 timestamp를 바꾸지 않음. 소속 날짜만 재계산
- 시간대 이동 시 현재 로컬 시간대 기준으로 재계산. 경계 근처 기록은 인접 날짜로 이동 가능

### 4.2 주·월 기간 [사실]

- 주간 습관은 `weekStartsOn` 요일의 `dayStartsAt`에 초기화
- 통계 달력·주간·연간 보기도 `weekStartsOn` 기준
- 월간 습관은 매월 1일 `dayStartsAt`에 초기화 [가정]

### 4.3 예정일(Due) 판정

해당 논리 날짜 d에서 습관이 예정인 조건. 전부 충족해야 목록에 표시.

1. `startsOn ≤ d ≤ endsOn` [사실]
2. d 시점에 유효한 RepeatPlan의 rule이 d 포함 [사실]
3. `archived = false`

주·월 목표 습관은 반복 규칙에 따라 기간 내 예정일마다 표시, 기간 합계가 목표에 달하면 기간 완료 (ADR-0002). 주·월 기간의 건너뛰기·휴가 적용은 ADR-0006.

### 4.4 상태 판정

기간(period) = goal.interval 단위(일/주/월). 우선순위 순서로 판정.

| 순위 | 조건 | 상태 |
|---|---|---|
| 1 | 휴가 기간에 포함 | skipped [사실] |
| 2 | DayMark = skipped | skipped |
| 3 | DayMark = failed | failed (통계상 missed와 동일) [가정] |
| 4 | good/todo: 기간 합계 ≥ 목표 | completed |
| 5 | bad: 기간 합계 ≥ 목표 | missed (즉시) [사실] |
| 6 | bad: 기간 종료, 합계 < 목표 | completed (자동) [사실] |
| 7 | 기간 진행 중 | pending |
| 8 | 기간 종료, 목표 미달 (good/todo) | missed |

- skipped: 취소선 표시, 통계에서 제외, 스트릭 유지 [사실]
- 건너뛰기 용도: 아픔 등 불가피한 사정. 게으름은 missed로 둠 [사실: 원본 안내 문구 → 도움말 텍스트로 사용]
- todo: 1회성 할 일. 지정 날짜 1회 완료로 종료 [가정]. `startsOn = endsOn`, daily, check 1/일로 저장 (ADR-0003)

### 4.5 스트릭

- 연속 completed 기간 수. skipped 기간은 건너뛰고 끊지 않음 [사실]
- skipped 기간은 스트릭 숫자에 더하지 않음 [가정]
- 오늘(진행 중 기간)이 pending이면 끊지 않음. 어제까지로 계산 [가정]
- missed/failed 발생 시 0
- `streakEnabled = false`면 계산·표시 안 함
- 최고 스트릭(best) 별도 계산

### 4.6 성공률 [가정: 계산식 원본 미확인]

- `completed ÷ (completed + missed + failed)`. pending·skipped 기간만 제외. 진행 중 기간이 이미 completed면 포함 (T05, ADR-0007)
- skipped 제외 [사실: 통계 영향 없음]

### 4.7 일일 진행률 (주간 스트립 링)

- `오늘 completed 수 ÷ 오늘 예정 습관 수`
- skipped, `excludeFromDailyProgress = true` 습관 제외 [사실]
- 그룹 헤더 링: 같은 식을 그룹 내 습관에 적용

### 4.8 기록 입력

- check: 탭 1회 = +1. 목표가 1회/일이면 다시 탭 = 그날 기록 삭제 [가정] (ADR-0002)
- count·custom: 탭 1회 = +1. + 버튼 동일
- minutes·hours: 탭 = 타이머 화면(오늘). 과거 날짜는 값 입력. 길게 누르기 메뉴의 "값 입력"으로 직접 입력
- 드래그: 행을 오른쪽으로 끌어 진행량 올리기 [사실]. 왼쪽으로 밀면 삭제 칸 (ADR-0009). 진행량 줄이기는 상세 화면 기록 수정·삭제
- 모든 입력은 Log 1건 추가. 수정·삭제는 기록 목록에서

### 4.9 타이머 [사실: 기능 / 가정: 구현 방식]

- 시작 시각을 저장하고 경과 시간은 `now − startedAt`로 계산 (백그라운드 중단 대비)
- 정지 시 경과 분을 Log로 저장
- 간격 알림: 앱이 화면에 떠 있을 때 소리·진동
- 목표 도달 시 자동 정지 옵션
- 화면 켜짐 유지: Screen Wake Lock API

### 4.10 휴가 [사실]

- 시작일·종료일·이름(선택), 대상은 전체 또는 선택 습관
- 기간 내 대상 습관 자동 skipped

### 4.11 알림 (ADR-0012) [사실: 규칙]

- auto 모드: 가장 최근 기록 시각에 알림. 완료 전까지 매일 반복
- 이미 completed·skipped·missed·failed이거나 예정일이 아니면 생략 (휴가는 skipped)
- custom 모드: 지정 시각(최대 5개) 알림. good·todo 유형만 (bad는 알림 없음)
- 그룹 알림 끄기 시 소속(주·보조) 습관 알림 전부 끔
- dayStartsAt 이전 시각은 논리 날짜의 다음 달력 날짜에 발송
- 구현: 앱이 향후 14일 알림 목록을 계산해 Supabase에 통째로 올리고(데이터가 바뀔 때마다), 서버는 5분마다 발송 시각이 지난 것만 Web Push로 보낸다. 30분 넘게 늦은 알림은 버린다
- 서버로 가는 데이터: 알림 켠 습관의 아이콘·이름, 발송 시각, 푸시 구독 정보. 기록·통계는 보내지 않음
- iOS 16.4 이상, 홈 화면 설치 앱에서만 동작

---

## 5. 화면 명세

### 5.0 하단 탭

- 에이전트 · 습관(오늘) · 추천 · 통계 · 설정 (에이전트는 ADR-0014). 하위 화면(편집·상세·타이머·정렬)에서는 숨김
- 원본의 공유 탭은 10장 제외 기능이라 두지 않음

### 5.1 오늘(메인) 화면

스크린샷 기준 구성.

- 상단 바: 정렬(목록), 제목(Today/오늘 또는 날짜), 추가(+)
- 오늘 현황 카드: 선택 날짜의 완료·남음·실패·건너뜀 수와 할 일 완료/전체. 숨김·검색과 무관하게 전체 기준
- 보기 전환: 습관 | 할 일. 할 일 보기는 빠른 추가(이름·날짜)와 지난 할 일·오늘·예정·완료 목록
  - 두 보기는 가로로 붙은 페이지. 손가락을 따라 넘어가고 위 전환 표시도 함께 움직임. 습관 행 위 가로 제스처는 행이 받음 (ADR-0014)
- 주간 스트립: 7일. 요일명 + 날짜 + 일일 진행률 링. 연속 달성일은 선으로 연결. 오늘 강조. 날짜 탭 시 해당 날짜로 이동, 과거 날짜 기록 가능
- 그룹 섹션: 그룹명, 그룹 진행률 링, 접기/펼치기
- 습관 행
  - 배경: 습관 색상, 진행률만큼 채워지는 막대
  - 아이콘, 이름, 일정·목표 설명 (예: "매일, 20분/45분")
  - 스트릭 숫자(불꽃 아이콘)
  - 오른쪽 + 버튼(진행률 링 포함)
  - skipped: 취소선, completed/failed: 체크/X 표시 [사실: 나쁜 습관 체크·X 구분]
- 제스처
  - 탭: 4.8 규칙
  - 길게 누르기: 3열 격자 메뉴 [사실] — 건너뛰기, 실패로 표시, 완료(목표까지 남은 양 기록, bad 제외), 초기화(그날 기록·표시 삭제, 있을 때만), 복제, 메모 추가, 기록 초기화(전체 기록·표시·성취 삭제, 확인), 편집, 보관, 삭제. 아래 목록: 통계(상세 화면), 더 보기(값 입력)
  - 오른쪽 드래그: 진행량 조절 [사실]
  - 왼쪽 밀기: 삭제 칸 표시, 누르면 확인 후 삭제 (ADR-0009)
- 검색, 빠른 필터 [사실]. 순서 남음·완료·전체, 기본값 남음 (ADR-0013)
- 행 안 미니 차트(막대/격자/선) 선택 표시 [사실]
- 목록 숨김: 4.3 조건 미충족, 또는 숨김 토글(완료/실패/건너뜀)에 해당 [사실]

### 5.2 습관 편집 화면

- 이름, 아이콘, 색상
- 유형: 좋은 습관 / 나쁜 습관 / 할 일 [사실]
- 목표: 값, 단위, 기간(일/주/월)
- 반복: 3장 RepeatRule
- 시작일, 종료일 [사실]
- 주 그룹, 보조 그룹(복수) [사실]
- 스트릭 사용, 일일 진행률 제외
- 타이머 설정 (시간 단위일 때)
- 보관 (기존 습관)
- 리마인더: 켜기, 자동/직접 지정, 시각 목록 (4.11)
- 기존 습관의 반복·목표 변경 시 새 RepeatPlan 생성, 과거 기간은 이전 계획으로 판정

### 5.3 습관 상세 화면

- 달력(월): 날짜별 상태 색상
- 현재 스트릭, 최고 스트릭, 성공률, 총합
- 기간별 그래프, 막대 탭 시 값 표시 [사실: 선택 가능한 차트]
- 기록 목록: 시각, 값, 메모. 수정·삭제
- 메뉴(점 3개): 편집, 복제, 삭제

### 5.4 통계 화면 [사실: 구성 / 가정: 세부 지표]

- 섹션: 할 수 있는 것·못한 것, 주간 요약, 전체 달력, 스트릭 기록, 성공률, 습관별 그래프, 주간·연간 개요
- 할 수 있는 것·못한 것 (ADR-0011): 최근 28일 성공률로 잘 지킴(≥80%)·흔들림(50~80%)·어려움(<50%) 분류, 놓친 횟수, 요일별 완료율과 가장 약한 요일 [가정: 기준값]
- 할 일(todo)은 1회성이라 통계 대상에서 제외
- 저장된 순서에 없는 새 섹션은 맨 앞에 표시
- 섹션 순서 드래그 변경, `statsSectionOrder` 저장 [사실]
- 습관 선택 필터
- 주간 요약(Weekly Recap): 지난주 완료율, 습관별 달성 수, 최장 스트릭 [가정: 항목]

### 5.5 타이머 화면

- 큰 경과 시간 표시, 시작/일시정지/정지
- 목표 대비 진행률 링
- 옵션: 간격 알림, 목표 도달 자동 정지, 화면 켜짐 유지

### 5.6 정렬 화면

- 습관·그룹 드래그 정렬 [사실]
- 숨김 토글: 완료, 실패, 건너뜀 [사실]
- 진행률 보기: 채움 막대 / 막대 + % / 끔

### 5.7 설정 화면

- 일반: 언어(ko/en), 테마(다크/라이트/시스템), 강조색, 하루 시작 시각, 주 시작 요일
- 알림: 알림 받기 켜기/끄기 (권한 요청, 구독)
- 그룹: 추가, 이름 변경, 삭제, 정렬, 그룹 알림 켜기/끄기 [사실]
- 보관된 습관: 복원, 삭제
- 휴가: 추가, 편집, 삭제
- 데이터: JSON 내보내기, JSON 가져오기(덮어쓰기 전 확인), 마지막 백업 일시 표시
- 성취 목록

### 5.8 성취 [미확인: 원본 단계 기준]

- 습관별 스트릭 마일스톤: 3, 7, 14, 30, 60, 100, 365일 [가정]
- 달성 시 1회 축하 표시, 성취 목록에 기록

### 5.9 시각 디자인

- 기본 다크 테마, 검정 배경 + 습관별 채도 높은 색상 (스크린샷 기준)
- 모서리 둥근 카드, 진행률 링, 채워지는 막대
- 원본 아이콘·그래픽 복제 금지. 레이아웃과 조작 방식만 참고

### 5.10 추천 (ADR-0010)

- 기기 안 내장 템플릿 32개. 각각 분야·시간대·난이도·유형·목표·반복을 가짐
- 맞춤 입력: 관심 분야(복수), 주로 하는 시간(복수), 난이도(하나)
- 점수 [가정]: 분야 일치 +3, 시간대 일치 +2, 난이도 일치 +2, 최근 성공률 < 60%면 쉬움 +2, 템플릿 분야 성공률 ≥ 80%면 그 분야의 쉬움 아닌 것 +2
- 이미 만든 습관(templateId 또는 같은 이름)은 제외. 동점은 목록 순서
- 추가 누르면 템플릿 값이 채워진 편집 화면. 서버·외부 API 없음

### 5.11 에이전트 (ADR-0013, ADR-0014)

- 자유롭게 쓴 글 → "정리하기" → 할 일 미리보기(이름·날짜, 항목별 ✕) → "N개 추가"
- 정리: Gemini API (사용자가 붙여넣은 본인 키, 기기에만 저장, 백업 제외). 날짜 없는 항목은 오늘
- 키가 없거나 호출 실패 시 규칙 파서: 줄바꿈·쉼표 분리, 번호·글머리표·중복 제거, 오늘·내일·모레·요일·M/D·M월 D일 인식, 날짜순
- AI 응답 검사: 50개 이하, 이름 80자 이하, 실제 날짜만. 입력 2000자 이하

---

## 6. 저장·백업

- 앱 시작 시 `navigator.storage.persist()` 요청
- 마지막 백업 후 7일 경과 시 설정 화면에 백업 안내 표시 [가정]
- 내보내기 파일: `habits-backup-YYYY-MM-DD.json`, 스키마 버전 포함
- 가져오기: 스키마 버전 검사, 실패 시 기존 데이터 유지

---

## 7. 구현 단계

### Phase 1: MVP

1. 프로젝트 생성, PWA 설정, i18n 기반, ADR-0001
2. `src/domain/`: 논리 날짜, 예정일 판정, 상태 판정(good·check·count), 스트릭, 일일 진행률 + 테스트
3. Dexie 스키마: Habit, RepeatPlan, Log, DayMark, Settings
4. 습관 편집 화면 (유형 good, 반복 daily/weekdays, 단위 check/count/minutes)
5. 오늘 화면: 주간 스트립, 습관 행, 탭 기록, 건너뛰기
6. 설정: 언어, 테마, 하루 시작 시각, 주 시작 요일
7. JSON 내보내기/가져오기
8. Vercel 배포, iPhone 홈 화면 설치 확인

### Phase 2

1. 그룹(주·보조), 접기, 그룹 진행률
2. 나쁜 습관, 할 일, 실패 표시
3. 반복 확장: monthDays, 목표 기간 week/month (주·월 N회 포함)
4. RepeatPlan 버전 관리
5. 길게 누르기 메뉴, 드래그 진행량 조절, 메모
6. 습관 상세 화면, 통계 화면, 섹션 순서 변경
7. 휴가, 정렬·숨김 토글

### Phase 3

1. 타이머
2. 성취, 주간 요약
3. 검색·필터, 행 미니 차트
4. ~~Web Push 알림~~ 제외 (ADR-0004) → Phase 5에서 구현 (ADR-0012)

### Phase 4

1. 하단 탭
2. 왼쪽 밀기 삭제
3. 오늘 현황 카드, 진행률 보기 옵션, 할 일 목록
4. 규칙 기반 추천 탭
5. 통계 할 수 있는 것·못한 것

### Phase 5

1. 길게 누르기 메뉴 개편 (완료, 초기화, 기록 초기화, 보관, 통계), 보관된 습관 복원
2. Web Push 리마인더 (Supabase)

### Phase 6

1. 할 일 일괄 추가 (규칙 기반 정리)
2. 필터 기본값 남음, 습관↔할 일 스와이프 전환

### Phase 7

1. 에이전트 탭 (Gemini, 규칙 파서 대체)
2. 습관·할 일 보기 연결된 가로 넘김

---

## 8. 테스트 케이스

| ID | Phase | 입력 | 기대 결과 |
|---|---|---|---|
| T01 | 1 | dayStartsAt 04:00, 6/2 02:00 기록 | 6/1 소속 |
| T02 | 1 | dayStartsAt 04:00, 6/2 04:00 기록 | 6/2 소속 |
| T03 | 1 | dayStartsAt 00:00으로 변경 후 T01 기록 조회 | 6/2 소속, timestamp 불변 |
| T04 | 1 | 매일 습관, 6/1~6/5 완료 | 6/5 기준 스트릭 5 |
| T05 | 1 | 6/1~6/5 완료, 6/6 건너뜀, 6/7 완료 | 6/7 기준 스트릭 6, 성공률 6/6 |
| T06 | 1 | 6/1~6/5 완료, 6/6 기록 없음, 6/7 조회 | 스트릭 0, 성공률 5/6 |
| T07 | 1 | 오늘 기록 없음(진행 중), 어제까지 3일 연속 | 스트릭 3 유지 |
| T08 | 1 | 월·수·금 습관, 화요일 조회 | 목록에 없음 |
| T09 | 1 | count 목표 3, 탭 2회 | pending, 진행률 67% |
| T10 | 1 | 오늘 예정 4개 중 2개 완료, 1개 건너뜀 | 일일 진행률 2/3 |
| T11 | 1 | 내보내기 → 데이터 삭제 → 가져오기 | 습관·기록 수 일치 |
| T12 | 2 | 나쁜 습관 목표 3/일, 기록 2, 하루 종료 | completed |
| T13 | 2 | 나쁜 습관 목표 3/일, 기록 3 | 즉시 missed |
| T14 | 2 | 전체 휴가 6/10~6/12, 스트릭 5 상태 | 6/13 완료 후 스트릭 6 |
| T15 | 2 | weekStartsOn 월요일, 주간 목표 3회 | 월요일 04:00에 합계 0으로 초기화 |
| T16 | 2 | 6/1~6/10 매일 → 6/11부터 월·수·금으로 변경 | 6/1~6/10 판정 변화 없음 |
| T17 | 2 | excludeFromDailyProgress 습관 완료 | 일일 진행률 분자·분모 변화 없음 |
| T18 | 2 | 보조 그룹 2개 지정 | 두 그룹 섹션 모두에 표시 |
| T19 | 3 | 타이머 목표 30분, 자동 정지 켜짐 | 30분에 정지, Log 30 저장 |
| T20 | 3 | 타이머 실행 중 앱 백그라운드 10분 후 복귀 | 경과 시간 10분 반영 |
| T21 | 4 | 이미 만든 템플릿이 있는 상태에서 추천 | 그 템플릿 제외 |
| T22 | 4 | 최근 성공률 40%에서 추천 | 쉬움 템플릿이 위로 |
| T23 | 4 | 성공률 100% / 60% / 20% 습관 | 잘 지킴 / 흔들림 / 어려움 |
| T24 | 4 | 월·화만 놓친 매일 습관 | 가장 약한 요일 = 월 (동률이면 앞 요일) |
| T25 | 5 | 오늘 이미 완료한 습관, 09:00 알림 | 오늘 생략, 내일부터 14일 |
| T26 | 5 | dayStartsAt 04:00, 01:00 알림 | 다음 달력 날짜 01:00 발송 |
| T27 | 5 | 알림 끈 그룹 소속·나쁜 습관·알림 끈 습관 | 알림 없음 |
| T28 | 5 | auto 모드, 최근 기록 20:15 | 20:15 발송, 기록 없으면 없음 |
| T29 | 6 | '1. 장보기
- 빨래

• 장보기
운동, 독서' | 장보기·빨래·운동·독서 4개, 선택 날짜 |
| T30 | 6 | 9/28(월)에 '금요일 보고서', '내일까지 은행', '치과 10/3' | 은행 9/29, 보고서 10/2, 치과 10/3 순 |
| T31 | 7 | AI 응답에 빈 이름·숫자 이름·null·중복·2026-02-31·'내일' 날짜 | 빈·잘못된 항목 제거, 잘못된 날짜는 오늘, 날짜순 |
| T32 | 7 | API 키 저장 후 내보내기 → 가져오기 | 파일에 키 없음, 가져온 뒤에도 기기 키 유지 |

---

## 9. 미확인·가정 목록

| 항목 | 명세 값 | 상태 |
|---|---|---|
| 목표 단위 전체 목록 | check, count, minutes, hours, custom | [가정] |
| skipped 기간의 스트릭 합산 | 더하지 않음 | [가정] |
| 성공률 분모 | completed + missed + failed | [가정] |
| failed의 통계 처리 | missed와 동일 | [가정] |
| 성취 단계 | 3/7/14/30/60/100/365일 | [가정] |
| todo 반복 여부 | 1회성 | [가정] |
| 월간 기간 초기화 | 매월 1일 dayStartsAt | [가정] |
| 주간 요약 항목 | 완료율, 습관별 달성 수, 최장 스트릭 | [가정] |
| 추천 점수·기준값 | 5.10 | [가정] |
| 강점·약점 기준 | 28일, 80%/50% | [가정] |
| 일괄 추가 연도 없는 날짜 | 올해 | [가정] |
| 보기 스와이프 기준 (페이지 밖) | 60px, 가로 ≥ 세로×2 | [가정] |
| 에이전트 모델 | gemini-3.5-flash-lite | [가정] |
| PWA 저장소 자동 삭제 예외 | 홈 화면 설치 시 예외로 추정 | [미확인] |

---

## 10. 제외 기능

위젯, Apple 건강 연동, Siri 단축어, Apple Watch, 앱 차단, iCloud 동기화, 친구 공유, 온보딩 퀴즈, 결제·구독, 기기 간 기록 동기화

---

## 11. 출처

- Grit 도움말 센터: https://gritapp.net/help-center
- Grit 소개 페이지: https://gritapp.net/
- App Store (버전 기록 포함): https://apps.apple.com/ie/app/grit-habits-routines-goals/id6446997766
- UI 분석: https://screensdesign.com/showcase/grit-daily-habit-tracker
- 사용자 제공 App Store 스크린샷 (한국 스토어, 버전 6.0.1)
