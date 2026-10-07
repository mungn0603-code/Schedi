# HANDOFF: 지금 상태 그대로 이어받기

이 문서는 **현재 시점(2026-10-07, 커밋 4018757 이후)의 상태**만 적는다.
- 어떻게 여기까지 왔는지: [PROJECT_LOG](PROJECT_LOG.md)
- 왜 그렇게 정했는지: [ADR 색인](adr/README.md)
- 정확한 동작 규칙: [SPEC.md](SPEC.md)

## 1. 이 앱이 하는 일

할 일을 문장으로 적으면 AI가 일정·주기 일정·루틴으로 정리하고, 사람은 승인만 한다. 일정이 중심이고 루틴은 보조다. iPhone 홈 화면에 설치하는 PWA이고, 오프라인에서도 동작한다.

- 로그인하지 않으면 기기(IndexedDB)에만 저장한다
- Google로 로그인하면 여러 기기와 동기화하고, Claude 같은 외부 AI가 MCP로 일정을 보고 바꿀 수 있다

## 2. 되는 것 / 남은 것

| 영역 | 상태 |
|---|---|
| 일정·루틴·통계·회고·추천·에이전트 | 됨. 운영 배포 중 |
| 푸시 알림 | 됨. 2026-09-28 iPhone 수신 확인(오차 2분). 미팅·마감 알림(ADR-0052)의 실기기 수신은 미확인 |
| 캘린더 구독 | 서버 배포·왕복 확인. iPhone 구독 창·잠금화면 위젯 표시는 미확인([qa](qa/iphone-checklist.md)) |
| 동기화 엔진 | 됨. 앱 테스트 T98~T104, 서버 병합 RPC는 롤백 트랜잭션으로 확인 |
| Google 로그인 | 됨. 2026-10-05 PC 브라우저 로그인 확인. iPhone 홈 화면 앱은 미확인. 로그인하면 Gemini 키도 계정에 저장(ADR-0069) |
| MCP 서버 | 코드 완료(T105). 2026-10-06 재배포, `health?selftest`가 로컬 `selfTest()`와 같음(로컬은 `TZ=UTC`로 비교). 2026-10-06 Supabase OAuth 서버·동적 클라이언트 등록을 켜고 Claude 커스텀 커넥터로 연결해 조회(`get_schedule`)와 바꾸기(`add_todos`·`postpone`·`complete`·`undo`·`edit`·`add_memo`)까지 확인. 나머지 도구의 실제 호출은 미확인 |
| 개인정보 처리방침 | `/privacy.html` |

## 3. 핵심 파일

| 파일 | 왜 중요한가 |
|---|---|
| `src/domain/status.ts` | 상태 판정·스트릭·성공률. 대부분의 화면이 여기에 기댄다 |
| `src/db/actions.ts` | 모든 저장의 입구 |
| `src/db/sync.ts` | 쓰기를 가로채는 동기화 미들웨어. 로그인 전에는 아무것도 안 한다 |
| `src/services/sync.ts` | 올리기·내려받기·로그인 흐름 |
| `src/domain/agent.ts` + `src/db/runCard.ts` | 에이전트와 MCP가 함께 쓰는 조회·작업 |
| `src/server/mcpCore.ts` | MCP 핵심. 고치면 `npm run build:mcp` 후 재배포 |
| `supabase/migrations/20261005000000_sync.sql` | 서버 스키마와 병합 규칙 |

전체 목록: [FILE_GUIDE](FILE_GUIDE.md)

## 4. 사용자가 해야 할 일

Google 로그인 설정(Google Cloud OAuth 클라이언트, Supabase Google 제공자)은 2026-10-05에 끝냈다. 클라이언트 ID는 공개값이라 코드에 들어 있어 환경 변수가 없어도 된다(ADR-0069). MCP 연결 설정도 2026-10-06에 끝냈다. 지금 남은 설정은 없다.

- Supabase 설정값: Authentication → URL Configuration의 Site URL은 `https://habit-tracker-cyan-two.vercel.app`, OAuth Server의 Authorization Path는 경로만 `/oauth/consent`. 동의 화면 주소는 Site URL + 경로로 만들어진다(Site URL이 기본값 localhost면 연결 도중 localhost로 보내진다)
- Supabase → Authentication → OAuth Apps에는 허용된 `Claude` 클라이언트 2개만 남겼다(2026-10-07에 허용 없는 `Claude` 8개와 `setup-check`를 지웠다). Claude는 연결을 시도할 때마다 클라이언트를 새로 등록하므로 다시 쌓일 수 있다

`src/server`·`src/domain`·`src/db`를 고치면 MCP를 다시 배포한다: `npm run build:mcp` → `npx supabase functions deploy mcp --no-verify-jwt --project-ref srxaxmpiwbivtaoybkib` (먼저 `npx supabase login`)
- 확인: `…/functions/v1/mcp/health?selftest`의 결과가 로컬 `selfTest()`와 같은지 본다. 로컬 시간대가 UTC가 아니면 `createdAt`이 달라지므로 `TZ=UTC`로 돌린다

## 5. 서버

| 무엇 | 값 |
|---|---|
| 배포 | Vercel `habit-tracker`, https://habit-tracker-cyan-two.vercel.app (GitHub `mungn0603-code/Schedi` main push 시 자동) |
| Supabase | 프로젝트 `habitty-push`, ref `srxaxmpiwbivtaoybkib`, 서울 리전 |
| 테이블 | `push_config`·`push_devices`·`push_reminders`(알림), `calendar_feeds`(피드), `records`(동기화) |
| Edge Function | `push-sync`, `push-send`, `calendar-feed`, `mcp` |
| 비밀값 | `push_config` 테이블에만. 저장소에 두지 않는다 |

## 6. 확인하지 못한 것

[SPEC 9장](SPEC.md) 미확인 목록이 정본이다. 주요 항목:

- 에이전트가 여러 지시를 실제 Gemini 응답에서 빠뜨리지 않는지(ADR-0072), 함수 인자를 글로 쓰는 답이 다시 묻기로 살아나는지(ADR-0073). 둘 다 가짜 응답으로만 확인. 계속 나오면 3.1 Flash-Lite·Flash와 비교
- 홈 화면 PWA에서 Google 로그인 버튼·팝업이 뜨는지
- MCP의 나머지 도구(삭제·보관·복제·건너뛰기·단계·루틴 변경·휴가 등)의 실제 호출
- 캘린더 구독을 끄고 다시 켰을 때 iPhone의 기존 구독에 이어서 채워지고 색이 유지되는지(ADR-0076, 개발 서버에서 주소가 같은 것만 확인)
- 설정의 MCP 줄에 연결된 앱이 이름별 한 줄로 보이는지, 계정 삭제 버튼 간격(로그인 상태 화면은 미확인)
- 미팅·마감 알림의 iPhone 도착, 하루 종일 일정이 잠금화면 위젯에 보이는지
- 저장소 이름을 Schedi로 바꾼 뒤에도 Vercel 자동 배포가 이어지는지
- 앱 번들 833KB(supabase-js 추가). 첫 실행이 느리면 로그인 코드를 나눠 불러온다
