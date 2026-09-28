# 타이머

단위가 분·시간인 습관을 오늘 날짜에서 탭하면 열린다.

## 사용법

- 큰 경과 시간, 시작 / 일시정지 / 정지, 목표 대비 진행률 링
- 정지하면 경과 시간이 기록 1건으로 저장
- 옵션: 간격 알림(앱이 화면에 있을 때 소리·진동), 목표 도달 시 자동 정지, 화면 켜짐 유지

## 핵심 규칙

- 시작 시각을 저장하고 경과 시간은 `now − startedAt`로 계산 → 앱을 백그라운드로 보냈다 돌아와도 정확
- 화면 켜짐 유지는 Screen Wake Lock API
- 원본: [SPEC.md](../../SPEC.md) 4.9·5.5절

## 코드 위치

| 파일 | 내용 |
|---|---|
| `src/features/timer/TimerScreen.tsx` | 타이머 화면 |
| `src/domain/timer.ts` | `elapsedMs`, `autoStopValue`, `intervalAlertDue` |
| `src/db/actions.ts` | `startTimer`, `pauseTimer`, `stopTimer` |

## 테스트

`src/domain/timer.test.ts`: T19(목표 30분 자동 정지), T20(백그라운드 10분 후 복귀)
