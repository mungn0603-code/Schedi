# FILE_GUIDE: 각 파일은 무엇을 하는가

폴더마다 하는 일이 정해져 있다(CLAUDE.md 7장).

- `src/domain/`: 순수 규칙. UI·DB·네트워크를 쓰지 않고, 테스트가 함께 있다
- `src/db/`: Dexie 저장, 동기화 기록
- `src/services/`: 외부 연동
- `src/features/`: 화면. 기능 폴더끼리 서로 가져다 쓰지 않는다
- `src/components/`: 두 화면 이상이 쓰는 UI
- `supabase/`: 서버
- `docs/`: 문서

```
grit/
├─ README.md          프로젝트 소개 (처음 볼 곳)
├─ index.html         앱 HTML 진입점 (Vite가 루트에서 찾는다)
├─ package.json       의존성과 실행 명령 (npm run dev·test·build·lint·build:mcp)
├─ tsconfig.json      TypeScript 묶음. 실제 설정은 config/를 가리킨다
├─ vercel.json        배포 설정 (Vercel이 루트에서 찾는다)
├─ src/               앱 코드
│  ├─ main.tsx        시작점: 동기화 시작, /oauth/consent 분기, 단축어 기록 수신
│  ├─ App.tsx         탭·화면 전환, 회고·튜토리얼 띄우기, 테마
│  ├─ store.tsx       화면이 읽는 데이터(전체 로드), 알림·캘린더 피드 올리기, 시간대 기록
│  ├─ nav.ts          탭 위에 쌓이는 하위 화면
│  ├─ domain/         순수 규칙 21종 + 테스트
│  ├─ db/             Dexie 스키마·저장 함수·백업·동기화
│  ├─ services/       Gemini, 푸시, 캘린더, Supabase, 동기화
│  ├─ server/         MCP Edge Function용 핵심 (묶어서 supabase/functions/mcp로)
│  ├─ features/       탭·화면 10개 폴더
│  ├─ components/     공용 UI
│  └─ i18n/           ko.json, en.json
├─ supabase/          Edge Function 4개, 마이그레이션 3개
├─ public/            아이콘, 푸시 서비스 워커, 개인정보 처리방침
├─ config/            도구 설정 (vite·vite.mcp·tsconfig.app·tsconfig.node·oxlintrc)
├─ scripts/           아이콘 생성 스크립트
├─ docs/              명세(SPEC), 표준 문서, ADR, 기능 문서, iPhone 점검표
└─ .github/workflows/ Supabase 일시중지 방지 핑
```

## src/domain/: 순수 규칙

현재 시각은 인자로 받는다. AI 응답은 `clean*` 검사 함수를 거친다.

| 파일 | 하는 일 |
|---|---|
| `types.ts` | 데이터 타입(Habit, RepeatPlan, Log, DayMark, Settings …) |
| `date.ts` | 논리 날짜(`dayStartsAt` 이전은 전날), 주·월 기간, 날짜 더하기 |
| `status.ts` | 예정일 판정, 기간별 상태(완료·놓침·건너뜀·진행 중), 스트릭, 성공률 |
| `schedule.ts` | 일정 페이지 구성. 할 일·주기 일정·루틴 구분 |
| `stats.ts` | 통계 카드, 할 일 요약, 완료·미완료 분석 표 |
| `recap.ts` | 회고(지난주~오늘) 숫자와 AI 응답 검사 |
| `agent.ts` | 에이전트 함수 결과 계산(`scheduleView`·`routinesView`)과 작업 카드 검사(`resolveCall`) |
| `todoParse.ts` | 할 일 규칙 파서(키 없을 때)와 AI 할 일 검사 |
| `steps.ts` | 메모 안 단계("· " 할 단계, "✓ " 끝낸 단계) |
| `reminders.ts` | 앞으로 14일 알림 목록 계산 |
| `calendar.ts` | 캘린더 구독 피드 .ics 만들기 |
| `sync.ts` | 동기화 규칙: HLC, 바뀐 필드, 서버 병합, 받은 행 합치기 |
| `recommend.ts` | 루틴 추천 검사와 내장 목록 |
| `habitDraft.ts`, `vacationDraft.ts`, `groupPlan.ts`, `categories.ts` | AI 루틴 채우기·휴가 채우기·그룹 정리·한 일 분류의 응답 검사 |
| `timer.ts` | 타이머 경과 시간 |
| `reorder.ts` | 순서 변경 화면의 이동 계산 |
| `events.ts` | 단축어 URL → 기록 |
| `launch.ts` | LLM 착수 프롬프트 |

## src/db/: 저장

| 파일 | 하는 일 |
|---|---|
| `db.ts` | Dexie 스키마(v1~v6), 기본 설정, 동기화 미들웨어 등록 |
| `actions.ts` | 저장 함수 전부(기록, 표시, 습관 저장·삭제, 할 일 추가·편집, 휴가, 그룹, 초기화) |
| `runCard.ts` | 에이전트 작업 하나 실행. 앱 에이전트 탭과 MCP 서버가 같이 쓴다 |
| `load.ts` | DB 전체를 화면·에이전트 모양으로 불러오기. 앱과 MCP 서버가 같이 쓴다 |
| `sync.ts` | 쓰기를 가로채 바뀐 필드를 `outbox`에 기록, 받은 행 쓰기, 첫 로그인 전체 기록, 기기 데이터 지우기 |
| `backup.ts` | JSON 내보내기·가져오기, 백업 안내 기준 |

## src/services/: 외부 연동

| 파일 | 하는 일 |
|---|---|
| `gemini.ts` | Gemini 호출 공통, 에이전트 함수 선언(`TOOLS`)·할 일 규칙. MCP 도구 목록도 여기서 가져간다 |
| `supabase.ts` | Supabase 클라이언트(공개 키) |
| `sync.ts` | 올리기→내려받기, 동기화 때 정하기, 로그인·로그아웃·계정 삭제 흐름 |
| `push.ts` | 푸시 구독과 알림 목록 올리기 |
| `calendar.ts` | 캘린더 피드 올리기·끄기, 구독 주소 |

## src/server/: MCP 핵심

| 파일 | 하는 일 |
|---|---|
| `mcpCore.ts` | 요청마다 메모리 IndexedDB에 사용자 데이터를 넣고 에이전트와 같은 함수로 조회·작업. 사용자 시간대로 시각을 옮겨 계산(`shiftMs`), 배포 검증용 `selfTest`. `npm run build:mcp`로 `supabase/functions/mcp/core.js`가 된다 |

## src/features/: 화면

| 폴더 | 화면 |
|---|---|
| `schedule/` | 일정 탭: 일정·루틴 두 페이지(`TodayScreen`), 주간 스트립, 행, 길게 누르기 메뉴, 목록 메뉴, 순서 변경, 행 안 진행률 |
| `agent/` | 에이전트 탭: 지시 → 작업 목록 → 승인 |
| `recommend/` | 추천 탭 |
| `stats/` | 통계 탭: 카드뉴스, 할 일 보기, 한 일 분류, SNS·수면 |
| `settings/` | 설정 탭: 계정(`AccountSection`), MCP(`McpSection`), 그룹 AI 정리, 휴가 시트 |
| `editor/`, `detail/`, `timer/` | 편집, 상세(격자 포함), 타이머 |
| `tutorial/` | 첫 실행 튜토리얼과 예시 데이터 |
| `oauth/` | MCP 연결 동의 화면(`/oauth/consent`) |

## src/components/: 공용

| 파일 | 하는 일 |
|---|---|
| `ui.tsx` | Header, Sheet, Fold, Toggle 등 기본 UI(여닫는 움직임 포함) |
| `MemoSheet.tsx` | 메모 시트(단계, AI로 나누기, 미루기) |
| `RecapSheet.tsx` | 회고 시트 |
| `GoogleButton.tsx` | Google 로그인 버튼(GIS, nonce, 화면 폭에 맞춰 다시 그림) |
| `useSignedIn.ts` | 로그인했는가(계정·데이터 구역·회고가 같은 기준) |
| `format.ts`, `palette.ts` | 표시 형식, 색 |

## supabase/: 서버

| 파일 | 하는 일 |
|---|---|
| `migrations/20260928000000_push.sql` | 푸시 테이블, 5분 cron |
| `migrations/20261001000000_calendar.sql` | 캘린더 피드 테이블 |
| `migrations/20261005000000_sync.sql` | `records` 테이블, RLS, `push_changes`(병합)·`delete_me` |
| `functions/push-sync`, `push-send` | 알림 목록 받기, 5분마다 발송 |
| `functions/calendar-feed` | .ics 저장·제공 |
| `functions/mcp/index.ts` | MCP 진입점: 인증(401 + 메타데이터), 레코드 불러오기, 결과 올리기 |
| `functions/mcp/core.js` | **생성 파일**. 손으로 고치지 않는다(`npm run build:mcp`) |

## config/: 도구 설정

명령은 package.json이 `--config config/…`로 넘긴다. 루트에는 도구가 루트에서만 찾는 파일만 남긴다.

| 파일 | 하는 일 |
|---|---|
| `config/vite.config.ts` | 앱 빌드·개발 서버·테스트(Vitest), PWA(오프라인·아이콘·푸시 워커) |
| `config/vite.mcp.config.ts` | MCP 핵심 묶음 빌드 |
| `config/tsconfig.app.json`, `tsconfig.node.json` | 앱 코드, 설정 파일의 타입 검사 (루트 `tsconfig.json`이 묶는다) |
| `config/oxlintrc.json` | 린트 규칙. 생성 파일 `core.js`는 `npm run lint` 명령에서 제외한다 |

## 루트 파일

| 파일 | 하는 일 |
|---|---|
| `vercel.json` | `/oauth/*`를 앱으로 보내기, 캐시 헤더(이름에 해시가 붙은 `/assets/*`는 1년. 나머지는 매번 확인) |
| `.env.example` | 로컬 개발 환경 변수 예시. 로그인을 쓰려면 `VITE_GOOGLE_CLIENT_ID`가 필요하다 |

## docs/

| 문서 | 내용 |
|---|---|
| [README](README.md) | 문서 지도와 읽는 순서 |
| [HANDOFF](HANDOFF.md) | 지금 상태: 되는 것, 남은 것, 서버 상태 |
| [PROJECT_LOG](PROJECT_LOG.md) | 날짜별 진행 기록 |
| [FILE_GUIDE](FILE_GUIDE.md) | 이 문서 |
| [SPEC](SPEC.md) | 지금 동작의 정본 명세 |
| [adr/](adr/README.md) | 결정 기록 68개와 색인 |
| [features/](features/README.md) | 기능별 사용법·규칙·코드 위치 |
| [qa/iphone-checklist](qa/iphone-checklist.md) | iPhone 실기기 점검표 |
