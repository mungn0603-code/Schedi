<div align="center">

# 📅 Schedi

**할 일을 문장으로 적으면, AI가 일정으로 정리하고 사람은 승인만 한다.**

iPhone 홈 화면에 설치하는 일정·루틴 관리 PWA · 천안 AX 개인 프로젝트 · 2026-09-28 ~ 진행 중

[지금 상태](docs/HANDOFF.md) · [파일 안내](docs/FILE_GUIDE.md) · [명세](docs/SPEC.md) · [결정 기록](docs/adr/README.md) · [진행 기록](docs/PROJECT_LOG.md)

</div>

---

## 무엇을 하나

할 일은 머릿속에 한 덩어리로 떠오른다. 예: "내일 3시 치과, 보고서는 금요일까지, 운동은 월수금". 이걸 앱의 칸에 하나씩 나눠 넣는 일이 귀찮아서 기록을 그만두게 된다.

Schedi는 이 한 덩어리를 그대로 받는다.
- AI가 할 일·주기 일정·루틴으로 나눠 작업 목록을 만들고, 사람은 확인하고 승인만 한다
- 마감 전에는 푸시 알림이 오고, 잠금화면 캘린더 위젯에 다음 일정이 보인다
- 주가 바뀌면 회고가 지난주를 돌아보고 다음 방향을 제안한다

| 원칙 | 내용 |
|---|---|
| AI가 쓰고 사람은 승인 | AI 응답은 믿지 않는다. 모든 응답은 `src/domain/`의 검사 함수를 거치고, 저장 전에 사람이 본다 |
| 오프라인 우선 | 기기의 IndexedDB가 원본이다. 네트워크 없이 열리고 기록되며, 로그인했으면 연결될 때 따라잡는다 |
| 로그인은 선택 | 안 하면 기기에만 저장한다. Google로 로그인하면 여러 기기 동기화와 MCP 연결이 켜진다 |
| 무료로 운영 | Vercel·Supabase·Gemini 무료 등급만. AI 키는 사용자가 각자 넣는다 |

습관 판정 규칙(논리 날짜, 건너뛰기, 휴가, 스트릭, 반복 계획)은 공개된 iOS 습관 앱 자료를 기준으로 만들었다.

## 구조

```mermaid
flowchart LR
    subgraph Device["iPhone · PWA"]
      UI["화면<br/>src/features"] --> Store["store"]
      Store --> Dexie[("IndexedDB<br/>Dexie, 기기 원본")]
      Dexie -. 미들웨어가 바뀐 필드 기록 .-> Outbox[("outbox")]
      UI --> Domain["순수 규칙<br/>src/domain"]
    end
    Outbox -- push_changes --> Records
    Records -- seq 이후 내려받기 --> Dexie
    subgraph Supabase
      Records[("records<br/>RLS, 필드 단위 병합")]
      Auth["Auth<br/>Google · OAuth 2.1"]
      MCP["Edge Function mcp<br/>같은 Dexie 코드를 메모리 DB로"]
      Push["push-sync / push-send<br/>calendar-feed"]
    end
    MCP <--> Records
    Claude["Claude 등 외부 AI"] -- MCP --> MCP
    UI -- 사용자 키 --> Gemini["Gemini API"]
    Store -- 알림 목록·.ics --> Push
```

- **규칙은 앱 코드 한 곳에만** 둔다. 알림·캘린더 피드는 앱이 계산해 올리고, MCP 서버는 앱의 Dexie 코드를 그대로 돌린다([ADR-0068](docs/adr/0068-동기화-구현에서-정한-것.md))
- 동기화는 필드마다 HLC가 늦은 쪽을 남긴다. 두 기기가 같은 일정의 이름과 메모를 따로 고쳐도 둘 다 남는다([ADR-0066](docs/adr/0066-오프라인-우선-동기화.md))

## 기능

| 기능 | 한 줄 설명 | 문서 |
|---|---|---|
| 일정 탭 | 일정·루틴 두 페이지, 주간 스트립, 메모 시트(단계 체크·AI로 단계 나누기·미루기) | [schedule](docs/features/schedule.md) |
| 에이전트 | 지시 한 줄 → 작업 목록 → 승인 한 번으로 실행 | [agent](docs/features/agent.md) |
| 편집·상세 | 반복(한 번·매일·요일·매월)과 목표, 월 달력·스트릭·20주 격자 | [editor](docs/features/editor.md), [detail](docs/features/detail.md) |
| 추천 | AI 루틴 추천 + 규칙 검증 | [recommend](docs/features/recommend.md) |
| 통계·회고 | 카드뉴스, 완료·미완료 분석 표, 한 일 AI 정리, 주간 회고 | [stats](docs/features/stats.md) |
| 알림·캘린더 | 미팅 1시간 전·마감 2시간 전 푸시, 잠금화면 캘린더 위젯 | [reminders](docs/features/reminders.md), [calendar](docs/features/calendar.md) |
| 계정·동기화·MCP | Google 로그인, 여러 기기 동기화, Claude 등 외부 AI 연결 | [account-sync](docs/features/account-sync.md) |
| 설정·튜토리얼·타이머 | 백업, 보관, 첫 실행 안내, 시간 목표 타이머 | [settings-data](docs/features/settings-data.md), [tutorial](docs/features/tutorial.md), [timer](docs/features/timer.md) |
| 핵심 규칙 | 논리 날짜, 상태 판정, 스트릭, 성공률 | [core-rules](docs/features/core-rules.md) |

## 폴더 지도

```
grit/
├─ README.md       처음 볼 곳
├─ src/
│  ├─ domain/      순수 규칙 + 단위 테스트 (UI·DB·네트워크 없음)
│  ├─ db/          Dexie 저장, 백업, 동기화 미들웨어
│  ├─ services/    Gemini, 푸시, 캘린더, Supabase, 동기화
│  ├─ server/      MCP 핵심 (npm run build:mcp → supabase/functions/mcp/core.js)
│  ├─ features/    탭·화면별 폴더
│  ├─ components/  두 화면 이상이 쓰는 UI
│  └─ i18n/        ko, en
├─ supabase/       마이그레이션, Edge Function (push-sync, push-send, calendar-feed, mcp)
├─ public/         아이콘, 푸시 서비스 워커, 개인정보 처리방침
├─ docs/           SPEC(명세), HANDOFF, FILE_GUIDE, PROJECT_LOG, adr/, features/, qa/
├─ config/         도구 설정 (Vite, TypeScript, oxlint)
├─ scripts/        아이콘 생성
└─ 루트 파일       도구가 루트에서만 찾는 것: package.json, index.html, tsconfig.json, vercel.json, .gitignore, .env.example
```

파일 하나하나의 역할: [docs/FILE_GUIDE.md](docs/FILE_GUIDE.md) · 문서 읽는 순서: [docs/README.md](docs/README.md)

## 실행

```bash
npm install
npm run dev        # 개발 서버
npm run test       # 단위 테스트 (Vitest, 187개)
npm run build      # 타입 검사 + 프로덕션 빌드
npm run build:mcp  # MCP Edge Function용 묶음
```

iPhone 설치: Safari로 https://habit-tracker-cyan-two.vercel.app 열기 → 공유 → **홈 화면에 추가** → 홈 화면 아이콘으로 실행.
- 알림은 iOS 16.4 이상에서, 홈 화면에서 실행한 앱에서만 동작한다
- 리마인더 실기기 확인: 2026-09-28 iPhone에서 수신, 예정 시각 대비 오차 2분

## 데이터와 개인정보

- 로그인하지 않으면 기록·메모는 기기 밖으로 나가지 않는다. 이때는 주 1회 JSON 백업을 권한다. 로그인했으면 계정에 저장되므로 백업 파일이 필요 없다
- 로그인하면 일정·루틴·기록·메모·설정이 Supabase(서울 리전)에 저장된다. Gemini 키도 계정에 저장해 다른 기기에서 그대로 쓴다. 알림 기기 id는 보내지 않는다
- AI 버튼을 누를 때만 그 기능에 필요한 글·이름이 Gemini로 간다(사용자 본인 키)
- 알림을 켜면 알림 대상의 이름·발송 시각·푸시 구독 정보가, 캘린더 구독을 켜면 14일치 일정 이름·날짜·시각이 Supabase로 간다
- 분석 도구·광고 없음. 상세: [개인정보 처리방침](public/privacy.html)

## 기술

React · TypeScript · Vite · Dexie(IndexedDB) · vite-plugin-pwa · i18next · date-fns · Vitest · Vercel · Supabase(Postgres, Auth, Edge Functions, pg_cron) · Gemini API · MCP. 고정 결정과 작업 규칙: [.claude/CLAUDE.md](.claude/CLAUDE.md)
