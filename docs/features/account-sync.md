# 계정·동기화·MCP

로그인은 선택이다. 로그인하지 않으면 지금처럼 기기에만 저장한다. Google로 로그인하면 여러 기기에서 같은 일정을 쓰고, 외부 AI(Claude 등)가 MCP로 일정을 보고 바꿀 수 있다(ADR-0065~0068).

## 사용법

1. 설정 → 계정 → **Google로 계속하기**. 기기와 계정 양쪽에 기록이 있으면 **합치기 / 계정 것만 쓰기**를 고른다
2. 상태 한 줄: 동기화 중·올릴 변경 n개·HH:MM에 동기화됨. **지금 동기화**로 바로 맞춘다
3. MCP: 설정 → AI → MCP 서버 → **주소 복사** → claude.ai → 설정 → 커넥터 → 커스텀 커넥터 추가 → 붙여 넣고 연결 → Schedi 로그인 → **허용**
4. 연결 끊기: 같은 화면의 연결된 앱 목록에서 **연결 끊기**
5. 로그아웃(기기 데이터 지움), 계정 삭제(서버 기록과 계정 지움, 확인 2번)

## 핵심 규칙

- 기기의 IndexedDB가 원본이다. 화면은 지금처럼 Dexie만 읽는다
- 쓰기를 미들웨어가 가로채 바뀐 필드만 `outbox`에 적는다(HLC). 로그인 전에는 적지 않는다
- 올리기(`push_changes`) → 내려받기(`seq` 이후). 필드마다 늦은 HLC가 이긴다. 삭제는 표시로 남기고, 더 늦은 변경이 오면 되살린다
- `timers`, 알림 기기 id는 동기화하지 않는다. Gemini 키는 계정에 함께 저장한다(ADR-0069)
- 로그인했으면 JSON 백업과 백업 안내를 숨긴다(ADR-0069)
- MCP 서버는 앱의 Dexie 코드를 메모리 IndexedDB에서 그대로 돌린다. 바꾸는 도구는 부르면 바로 저장된다
- MCP 날짜는 `settings.timeZone`(앱이 적음) 기준. 런타임 시간대를 바꿀 수 없어서 기록 시각을 옮겨 계산한다

## 코드 위치

| 무엇 | 파일 |
|---|---|
| 병합·HLC·바뀐 필드 (순수) | `src/domain/sync.ts` |
| 미들웨어, 받은 행 쓰기, 첫 로그인 전체 기록 | `src/db/sync.ts` |
| 올리기·내려받기·로그인 흐름 | `src/services/sync.ts`, `src/services/supabase.ts` |
| Google 버튼 | `src/components/GoogleButton.tsx` |
| 설정 계정·MCP 구역 | `src/features/settings/AccountSection.tsx`, `McpSection.tsx` |
| MCP 동의 화면 (`/oauth/consent`) | `src/features/oauth/ConsentScreen.tsx`, `vercel.json` |
| MCP 핵심·묶음 | `src/server/mcpCore.ts` → `npm run build:mcp` → `supabase/functions/mcp/core.js` |
| MCP 진입점(인증·전송) | `supabase/functions/mcp/index.ts` |
| 서버 스키마·RPC | `supabase/migrations/20261005000000_sync.sql` |
| 에이전트 작업 실행(앱·MCP 공용) | `src/db/runCard.ts` |
| 개인정보 처리방침 | `public/privacy.html` |

## 사용자가 할 설정

1. Google Cloud 콘솔: OAuth 클라이언트(웹) 생성, 승인된 JavaScript 원본에 배포 주소와 `http://localhost:5173`
2. (선택) 다른 클라이언트를 쓰려면 환경 변수 `VITE_GOOGLE_CLIENT_ID`. 없으면 코드의 공개값을 쓴다(ADR-0069)
3. Supabase → Authentication → Providers → Google 켜고 클라이언트 ID 입력
4. Supabase → Authentication → URL Configuration의 Site URL을 `https://<배포 주소>`로. OAuth Server 켜기, 동적 클라이언트 등록 켜기, Authorization Path는 경로만 `/oauth/consent` (동의 화면 주소 = Site URL + 경로)
5. MCP 함수 재배포: `npm run build:mcp` 후 `npx supabase functions deploy mcp --no-verify-jwt --project-ref srxaxmpiwbivtaoybkib`

## 관련 ADR

ADR-0065(계정), ADR-0066(동기화), ADR-0067(MCP), ADR-0068(구현 세부), ADR-0069(키 저장·백업 숨김)

## 테스트

T98~T104(`src/domain/sync.test.ts`, `src/db/sync.test.ts`), T105(`src/server/*.test.ts`). 서버 병합 RPC는 롤백 트랜잭션에서 T100과 같은 입력으로 확인했다.
