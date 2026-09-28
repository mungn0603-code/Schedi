# habitty

iPhone 홈 화면에 설치해 쓰는 **개인용 습관 트래커 웹앱(PWA)**.
습관·기록·통계는 전부 기기 안(IndexedDB)에 저장되고, 설치 후에는 오프라인에서도 동작한다.

- **기기 안 저장**: 서버·로그인 없음. 백업은 JSON 내보내기/가져오기
- **무료**: Vercel·Supabase 무료 플랜만 사용
- **리마인더만 서버 사용**: 앱이 닫혀 있어도 알림이 오도록 Supabase가 Web Push를 보낸다 ([ADR-0012](docs/adr/0012-supabase-푸시-알림-서버-도입.md))
- **에이전트 탭만 외부 AI 사용**: 직접 넣은 Gemini 키로, 정리하기를 누를 때 입력한 글만 보낸다 ([ADR-0014](docs/adr/0014-에이전트-탭과-gemini-api.md))

기능·동작은 공개된 iOS 습관 앱 자료를 기준으로 만들었다. 상세 규칙은 [SPEC.md](SPEC.md).

## 기능

| 기능 | 한 줄 설명 | 문서 |
|---|---|---|
| 오늘 화면 | 주간 스트립, 탭·드래그 기록, 길게 누르기 메뉴, 할 일 목록 | [today](docs/features/today.md) |
| 습관 편집 | 좋은 습관·나쁜 습관·할 일, 목표(일/주/월), 반복, 그룹, 리마인더 | [habit-editor](docs/features/habit-editor.md) |
| 습관 상세 | 월 달력, 스트릭, 성공률, 그래프, 기록 수정 | [habit-detail](docs/features/habit-detail.md) |
| 통계 | 잘 지킴·흔들림·어려움, 약한 요일, 주간 요약, 전체 달력 | [stats](docs/features/stats.md) |
| 추천 | 관심 분야·시간대·난이도로 고르는 기기 안 템플릿 32개 | [recommend](docs/features/recommend.md) |
| 타이머 | 시간 목표 습관용. 백그라운드 후에도 경과 시간 유지 | [timer](docs/features/timer.md) |
| 설정·데이터 | 언어·테마·하루 시작 시각, 그룹, 휴가, 보관, 성취, 백업 | [settings-data](docs/features/settings-data.md) |
| 리마인더 | 지정 시각 또는 최근 기록 시각에 푸시 알림 | [reminders](docs/features/reminders.md) |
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
| 차트 | Recharts |
| PWA | vite-plugin-pwa |
| 다국어 | i18next (`ko`, `en`) |
| 날짜 | date-fns |
| 테스트 | Vitest |
| 배포 | Vercel |
| 푸시 알림 | Supabase (pg_cron + Edge Function + Web Push) |

## 폴더 구조

```
src/
  domain/      # 순수 도메인 로직 + 단위 테스트 (날짜, 상태, 스트릭, 알림 일정, 추천)
  db/          # Dexie 스키마, 저장 함수, 백업
  features/    # 화면: today, habit-editor, habit-detail, stats, recommend, timer, settings
  components/  # 공용 UI
  push/        # 푸시 구독·동기화 (클라이언트)
  i18n/        # ko.json, en.json
supabase/      # 알림 서버: DB 마이그레이션, Edge Function(push-sync, push-send)
public/        # 아이콘, 푸시 서비스 워커(push-sw.js)
docs/
  features/    # 기능별 문서
  adr/         # 설계 결정 기록
```

## 문서 지도

| 문서 | 내용 |
|---|---|
| [SPEC.md](SPEC.md) | 명세 원본. 데이터 모델, 도메인 규칙, 화면, 구현 단계, 테스트 케이스 |
| [docs/features/](docs/features/README.md) | 기능별 요약: 사용법, 코드 위치, 관련 ADR, 테스트 |
| [docs/adr/](docs/adr) | 설계 결정 기록 (ADR-0001~0014) |
| [docs/qa/iphone-checklist.md](docs/qa/iphone-checklist.md) | iPhone 실사용 점검 목록과 자동 점검 결과 |
| [CLAUDE.md](CLAUDE.md) | 작업 규칙 (고정 결정, 코드 규칙, 금지 사항) |

## 데이터와 개인정보

- 습관·기록·통계·메모는 기기 밖으로 나가지 않는다
- 알림을 켜면 **알림 켠 습관의 아이콘·이름, 발송 시각, 푸시 구독 정보**만 Supabase로 간다
- 분석 도구·외부 API 없음

## 진행 상태

- Phase 1~5 구현 완료 ([SPEC.md 7장](SPEC.md))
- 리마인더 실기기 확인: 2026-09-28 iPhone 수신, 예정 시각 대비 오차 2분 (설계 허용 범위 5분 이내)
