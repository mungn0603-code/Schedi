# Schedi

iPhone 홈 화면에 설치해 쓰는 **일정·루틴 관리 웹앱(PWA)**. 앱 이름은 Schedi.
일정·루틴·기록은 기기 안(IndexedDB)이 원본이고, 설치 후에는 오프라인에서도 동작한다. Google로 로그인하면 여러 기기와 동기화되고, Claude 같은 외부 AI가 MCP로 일정을 다룰 수 있다.

- **로그인은 선택**: 안 하면 기기에만 저장. 로그인하면 오프라인 우선 동기화(필드 단위 병합) ([ADR-0065](docs/adr/0065-여러-사용자와-Google-로그인.md), [0066](docs/adr/0066-오프라인-우선-동기화.md)). 백업은 JSON 내보내기/가져오기
- **MCP 서버**: 외부 AI가 앱 에이전트와 같은 도구로 일정을 보고 바꾼다. Supabase Auth OAuth로 연결 ([ADR-0067](docs/adr/0067-MCP-서버.md))
- **무료**: Vercel·Supabase 무료 플랜만 사용
- **그 밖의 서버 사용**: 앱이 닫혀 있어도 알림이 오도록 Supabase가 Web Push를 보내고([ADR-0012](docs/adr/0012-supabase-푸시-알림-서버-도입.md)), 캘린더 구독을 켜면 14일치 일정 이름·시각을 .ics로 보관한다([ADR-0053](docs/adr/0053-캘린더-구독-피드로-잠금화면에-일정.md))
- **외부 AI는 누를 때만**: 직접 넣은 Gemini 키로, 에이전트 정리(입력한 글)·한 일 정리(일정 이름)·루틴 추천(루틴·일정 이름)·회고(루틴과 놓친 할 일의 이름)·그룹 정리·단계 나누기(그 항목의 이름과 메모)를 누를 때만 보낸다 ([ADR-0014](docs/adr/0014-에이전트-탭과-gemini-api.md), [0028](docs/adr/0028-한-일-ai-분류.md), [0032](docs/adr/0032-ai-루틴-추천.md))

기능·동작은 공개된 iOS 습관 앱 자료를 기준으로 만들었다. 상세 규칙은 [SPEC.md](SPEC.md).

## 기능

| 기능 | 한 줄 설명 | 문서 |
|---|---|---|
| 일정 탭 | 일정·루틴 두 페이지, 주간 스트립, 탭·드래그 기록, 메모 시트(단계 체크·AI로 단계 나누기·1~7일 미루기) | [schedule](docs/features/schedule.md) |
| 에이전트 | 자유 문장 → 일정·루틴(반복 요일·시각·메모 요약) | [agent](docs/features/agent.md) |
| 편집 | 반복(한 번·매일·요일·매월), 목표, 일정으로 표시, 리마인더 | [editor](docs/features/editor.md) |
| 상세 | 월 달력, 스트릭, 성공률, 20주 격자, 기록 수정 | [detail](docs/features/detail.md) |
| 추천 | AI 루틴 추천 + 규칙 검증, 키 없으면 내장 목록 | [recommend](docs/features/recommend.md) |
| 통계 | 카드뉴스, 완료·미완료 분석 표, 할 일 보기, 한 일 AI 정리, SNS·수면, 회고(AI 분석·활동 방향·제안, 백업 안내) | [stats](docs/features/stats.md) |
| 타이머 | 시간 목표 루틴용. 백그라운드 후에도 경과 시간 유지 | [timer](docs/features/timer.md) |
| 설정·데이터 | 언어·테마·하루 시작 시각, 보관, 백업 | [settings-data](docs/features/settings-data.md) |
| 리마인더 | 지정 시각 또는 최근 기록 시각에 푸시 알림, 미팅 1시간 전·마감 2시간 전 | [reminders](docs/features/reminders.md) |
| 캘린더 구독 | 일정을 iPhone 캘린더·잠금화면 위젯에 표시 | [calendar](docs/features/calendar.md) |
| 계정·동기화·MCP | Google 로그인, 여러 기기 동기화, Claude 등 외부 AI 연결 | [account-sync](docs/features/account-sync.md) |
| 튜토리얼 | 첫 실행 안내 | [tutorial](docs/features/tutorial.md) |
| 핵심 규칙 | 논리 날짜, 상태 판정, 스트릭, 성공률, 진행률 | [core-rules](docs/features/core-rules.md) |

전체 목차: [docs/features](docs/features/README.md)

## iPhone에 설치

1. Safari로 `<배포 URL>` 열기 (Vercel 배포 주소)
2. 공유 → **홈 화면에 추가**
3. 홈 화면 아이콘으로 실행
4. 알림을 쓰려면 설정 → 알림 받기 켜기 (iOS 16.4 이상, 홈 화면에서 실행한 앱에서만 동작)

## 개발

```bash
npm install
npm run dev     # 개발 서버
npm run test    # 단위 테스트 (Vitest)
npm run build   # 타입 검사 + 프로덕션 빌드
npm run lint    # oxlint
```

| 항목 | 사용 |
|---|---|
| 프레임워크 | React + TypeScript + Vite |
| 저장소 | IndexedDB (Dexie) |
| 차트 | 직접 그린 CSS·SVG (ADR-0055) |
| PWA | vite-plugin-pwa |
| 다국어 | i18next (`ko`, `en`) |
| 날짜 | date-fns |
| 테스트 | Vitest |
| 배포 | Vercel |
| 푸시 알림 | Supabase (pg_cron + Edge Function + Web Push) |

## 폴더 구조

```
src/
  domain/      # 순수 로직 + 단위 테스트 (날짜, 상태·스트릭, 일정 목록, 통계, 파서, 추천 검증, 알림 일정)
  db/          # Dexie 스키마, 저장 함수, 백업
  services/    # 외부 연동: gemini.ts(AI 호출 전부), push.ts(푸시 구독·동기화), calendar.ts(캘린더 피드)
  features/    # 탭·화면별 폴더: schedule, agent, editor, detail, recommend, stats, timer, settings, tutorial
  components/  # 여러 화면이 쓰는 UI (Header, Sheet, 달력, 메모 시트, 표시 형식)
  i18n/        # ko.json, en.json
supabase/      # 서버: DB 마이그레이션, Edge Function(push-sync, push-send, calendar-feed)
public/        # 아이콘, 푸시 서비스 워커(push-sw.js)
docs/
  features/    # 기능별 문서
  adr/         # 설계 결정 기록
```

## 문서 지도

| 문서 | 내용 |
|---|---|
| [SPEC.md](SPEC.md) | 명세 원본. 지금 동작만 적는다. 데이터 모델, 도메인 규칙, 화면, 구현 단계, 테스트 케이스 |
| [docs/features/](docs/features/README.md) | 기능별 요약: 사용법, 코드 위치, 관련 ADR, 테스트 |
| [docs/adr/](docs/adr) | 설계 결정 기록. 바뀐 이유와 버린 안 |
| [docs/qa/iphone-checklist.md](docs/qa/iphone-checklist.md) | iPhone 실사용 점검 목록과 자동 점검 결과 |
| [.claude/CLAUDE.md](.claude/CLAUDE.md) | 작업 규칙 (고정 결정, 코드 규칙, 금지 사항) |

## 데이터와 개인정보

- 기록·통계·메모는 기기 밖으로 나가지 않는다. AI 버튼을 누를 때만 위에 적은 글·이름이 Google로 간다
- 알림을 켜면 **알림 대상 항목의 아이콘·이름, 발송 시각, 푸시 구독 정보**만 Supabase로 간다
- 캘린더 구독을 켜면 **14일치 일정 이름·날짜·시각**이 Supabase로 간다. 주소의 토큰을 아는 사람은 읽을 수 있다
- 데이터가 이 기기에만 있으므로 주 1회 백업을 권한다. 회고가 백업을 안내한다 ([ADR-0056](docs/adr/0056-주간-리캡에서-백업-권하기.md))
- 분석 도구 없음

## 진행 상태

- Phase 1~19 구현 ([SPEC.md 7장](SPEC.md)). iPhone에서 아직 확인하지 못한 항목은 [점검 목록](docs/qa/iphone-checklist.md)
- 리마인더 실기기 확인: 2026-09-28 iPhone 수신, 예정 시각 대비 오차 2분 (설계 허용 범위 5분 이내)
