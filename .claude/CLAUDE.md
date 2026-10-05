# CLAUDE.md: Schedi (일정·루틴 PWA) 작업 규칙

## 1. 프로젝트

- 일정·루틴 관리 웹앱(PWA), 앱 이름 Schedi. 일정 관리가 중심이고 루틴은 보조 (ADR-0017). 루틴 판정 규칙의 기준은 iOS 앱 Grit(GrittyApps)의 공개 자료
- 여러 사용자. 로그인하지 않으면 기기에만 저장, Google로 로그인하면 서버와 동기화 (ADR-0065). iPhone Safari에서 "홈 화면에 추가"로 설치해 사용. 천안 AX 개인 프로젝트 제출용
- 상세 명세: `docs/SPEC.md`. 명세와 코드가 충돌하면 명세 우선, 명세 변경은 사용자 승인 후

## 2. 고정 결정

변경이 필요하면 ADR 작성 후 사용자 승인을 받는다.

| 항목 | 결정 |
|---|---|
| 프레임워크 | React + TypeScript + Vite |
| 저장소 | IndexedDB (Dexie)가 기기 원본. 로그인하면 Supabase `records`와 오프라인 우선 동기화 (ADR-0065, ADR-0066) |
| 차트 | 직접 그린 CSS·SVG. 차트 라이브러리 없음 (ADR-0055) |
| PWA | vite-plugin-pwa (오프라인 실행, 홈 화면 아이콘) |
| 다국어 | i18next, `ko`·`en` 두 개 |
| 날짜 계산 | date-fns (가정. 대체 시 ADR) |
| 테스트 | Vitest |
| 배포 | Vercel 무료 플랜 |
| 푸시 알림 | Supabase 무료 플랜 (pg_cron + Edge Function + Web Push). 예외 사항은 ADR-0012 |
| 계정 | Supabase Auth, Google 로그인(GIS + signInWithIdToken). 로그인은 선택 (ADR-0065) |
| MCP | Supabase Edge Function `mcp`, Supabase Auth OAuth 2.1 서버로 인증 (ADR-0067, ADR-0068) |

## 3. 작업 순서

1. 요구사항 확인 → 설계 → 구현 계획 → 구현 → 검증. 단계 생략 금지
2. 구현 전 계획 제시 후 사용자 승인
3. `docs/SPEC.md` 7장의 Phase 순서대로 진행. 한 번에 기능 하나
4. 작업마다 변경 파일 목록과 영향 범위 보고
5. Phase 완료 조건: `docs/SPEC.md` 8장 테스트 케이스 중 해당 Phase 항목 전부 통과 + `npm run build` 성공

## 4. 코드 규칙

- 도메인 로직(논리 날짜, 상태 판정, 스트릭, 성공률, 진행률)은 UI와 분리해 `src/domain/`의 순수 함수로 작성하고 단위 테스트 필수
- 현재 시각은 함수 인자로 받는다. `Date.now()` 직접 호출 금지 (테스트 재현성)
- 기록(Log)은 timestamp만 저장. 날짜 소속은 조회 시점의 로컬 시간대와 `dayStartsAt`으로 매번 계산
- 사용자에게 보이는 문자열은 전부 i18n 키 사용. 하드코딩 금지
- IndexedDB 스키마 변경 시 Dexie 버전 올림과 마이그레이션 작성
- `docs/SPEC.md`의 [미확인]·[가정] 항목은 명세의 가정값으로 구현하고 ADR에 기록

## 5. ADR

- 위치: 저장소 `docs/adr/`. 한 결정당 한 파일
- 템플릿: `C:\Users\mungn\OneDrive\문서\.md\adr\ADR-TEMPLATE.md` (Michael Nygard 형식)
- 기존 ADR 수정 금지. 결정을 뒤집을 때 새 ADR 작성, 옛 파일은 상태만 "대체됨"으로 변경
- 첫 ADR: 2장 고정 결정 기록

## 6. 금지

- "Grit" 이름, 원본 아이콘·그래픽·스크린샷 사용
- 서버, 계정, 분석 도구, 외부 API 호출 추가 (예외: ADR-0065·0066 계정과 동기화, ADR-0067 MCP 서버, ADR-0012 푸시 알림 서버, ADR-0014 에이전트 탭 Gemini API(ADR-0062·ADR-0064 지시형, 조회 결과 포함), ADR-0028 한 일 AI 분류, ADR-0032 루틴 AI 추천, ADR-0053 캘린더 구독 피드, ADR-0057 AI로 단계 나누기. 범위를 넓히려면 새 ADR과 승인)
- 명세에 없는 기능 선제 구현

## 7. 폴더 구조

```
src/
  domain/        # 순수 로직 + 테스트 (UI·DB·네트워크 없음)
  db/            # Dexie 스키마, 저장 함수, 백업
  services/      # 외부 연동 (gemini.ts, push.ts, calendar.ts, supabase.ts, sync.ts)
  server/        # MCP Edge Function용 핵심 (npm run build:mcp → supabase/functions/mcp/core.js)
  features/      # 탭·화면별: schedule, agent, editor, detail, recommend, stats, timer, settings, tutorial, oauth
  components/    # 두 화면 이상이 쓰는 UI와 표시 형식
  i18n/          # ko.json, en.json
config/          # 도구 설정 (vite, vite.mcp, tsconfig.app·node, oxlintrc). 루트에는 도구가 루트에서만 찾는 파일만 둔다
docs/SPEC.md     # 명세 정본
docs/README.md   # 문서 지도와 읽는 순서
docs/HANDOFF.md  # 지금 상태의 단일 출처 (Phase가 끝나면 갱신)
docs/FILE_GUIDE.md  # 파일별 역할 (파일을 추가·이동하면 함께 고친다)
docs/PROJECT_LOG.md # 날짜별 진행 기록 (커밋할 때 한 줄씩)
docs/adr/        # 결정 기록. README.md가 색인 (ADR을 추가하면 한 줄 넣는다)
docs/features/   # 기능별 문서 (코드 위치가 바뀌면 함께 고친다)
```

- 한 화면에서만 쓰는 컴포넌트는 그 `features/` 폴더에, 두 곳 이상이면 `components/`로 옮긴다. 기능 폴더끼리 서로 가져다 쓰지 않는다

## 8. 확인 방법

- 개발: `npm run dev`
- 테스트: `npm run test`
- MCP 함수 묶음: `npm run build:mcp` (src/server·src/domain·src/db를 고치면 다시 묶고 `mcp` 함수를 재배포)
- 빌드: `npm run build`
- iPhone 확인: Vercel 배포 URL을 Safari로 열기 → 공유 → 홈 화면에 추가 → 홈 화면 아이콘으로 실행
