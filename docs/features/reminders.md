# 리마인더 (푸시 알림)

앱이 닫혀 있어도 iPhone에 습관 알림을 보낸다. 앱에서 유일하게 서버(Supabase 무료 플랜)를 쓰는 기능이다.

## 사용법

1. 홈 화면에 설치한 앱에서 설정 → **알림 받기** 켜기 (권한 허용, iOS 16.4 이상)
2. 편집 화면 → 리마인더 켜기 (에이전트가 시각을 읽으면 자동으로 켜짐, ADR-0033)
   - **자동**: 가장 최근 기록 시각에 알림. 완료 전까지 매일 반복
   - **직접 지정**: 시각 최대 5개 (좋은 습관·할 일만. 나쁜 습관은 알림 없음)
3. 그룹별 끄기는 그룹 화면을 없애 적용하지 않는다 (ADR-0026)

## 핵심 규칙

- 할 일 시각 알림(ADR-0052): 미팅은 시작 1시간 전, 마감은 2시간 전, 시각이 없으면 마감일 자정 마감으로 22:00. 리마인더 켜기와 무관, 완료하면 생략
- 이미 완료·건너뜀·놓침·실패이거나 예정일이 아니면 그날 알림 생략 (휴가는 건너뜀)
- `dayStartsAt` 이전 시각(예: 04:00 설정에서 01:00)은 다음 달력 날짜에 발송
- 원본: [SPEC.md](../../SPEC.md) 4.11절

## 구조

```
[앱] 데이터가 바뀔 때마다 향후 14일 알림 목록 계산 (src/domain/reminders.ts)
  │  POST 목록 통째로 교체
  ▼
[push-sync] Edge Function ──▶ push_devices / push_reminders 테이블
                                          ▲
[pg_cron] 5분마다 ──▶ [push-send] Edge Function: 발송 시각 지난 것 조회
                                          │  VAPID 서명 Web Push
                                          ▼
                              [iPhone] 서비스 워커(public/push-sw.js)가 알림 표시
```

- 발송 규칙은 앱 도메인 코드에만 있고, 서버는 받은 목록을 시각에 맞춰 보내기만 한다
- 30분 넘게 늦은 알림은 버린다 (서버 중단 후 몰아서 보내지 않음). 보낸 행은 하루 뒤 정리
- 구독이 만료(404·410)되면 기기와 알림 목록을 지운다
- 비밀값(VAPID 비공개 키, cron 비밀)은 저장소에 없고 Supabase `push_config` 테이블에만 있다
- 무료 프로젝트 일시중지 방지: GitHub Actions가 매일 한 번 상태 확인 호출 (`.github/workflows/supabase-keepalive.yml`)

## 서버로 가는 데이터

알림 켠 습관의 아이콘·이름, 발송 시각, 푸시 구독 정보. 기록·통계는 보내지 않는다.

## 한계

- 발송은 최대 약 5분(+ 함수 실행 시간) 늦을 수 있다 (5분 주기)
- 앱을 14일 넘게 열지 않으면 알림이 끊긴다
- 홈 화면에 설치한 앱에서만 동작 (Safari 탭에서는 안 됨)

## 코드 위치

| 파일 | 내용 |
|---|---|
| `src/domain/reminders.ts` | `computeReminders`, `autoTime`, `fireTime`, `dueFireTime`, `HORIZON_DAYS` |
| `src/services/push.ts` | 구독(`enablePush`), 해지(`disablePush`), 동기화(`syncPush`) |
| `src/store.tsx` | 데이터 변경 시 알림 목록 계산·동기화 호출 |
| `public/push-sw.js` | 푸시 수신·알림 표시·알림 탭 처리 |
| `supabase/functions/push-sync/index.ts` | 목록 교체(POST), 알림 끄기(DELETE), 상태 확인(GET) |
| `supabase/functions/push-send/index.ts` | 발송 |
| `supabase/migrations/20260928000000_push.sql` | 테이블, RLS, pg_cron 5분 일정 |

## 관련 ADR

- [ADR-0012](../adr/0012-supabase-푸시-알림-서버-도입.md) 리마인더용 푸시 알림 서버로 Supabase 무료 플랜 도입
- [ADR-0052](../adr/0052-할-일-시각과-미팅-마감-알림.md) 할 일 미팅 1시간 전·마감 2시간 전 알림
- [ADR-0004](../adr/0004-web-push-알림-제외.md) Web Push 알림 제외 (ADR-0012로 대체됨)

## 테스트

`src/domain/reminders.test.ts`: T25~T28, T80

## 실기기 검증 기록

| 날짜 | 기기 | 결과 |
|---|---|---|
| 2026-09-28 | iPhone (홈 화면 설치 앱) | 설정한 시각의 알림 수신. 예정 시각 대비 오차 2분 (허용 범위 5분 이내) |
