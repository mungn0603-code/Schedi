# 핵심 규칙

모든 화면이 공유하는 판정 로직. UI와 분리된 순수 함수이고 현재 시각은 인자로 받는다.

## 요약

| 개념 | 규칙 |
|---|---|
| 논리 날짜 | 하루 경계는 자정이 아니라 `dayStartsAt`(기본 04:00). 04:00 설정에서 6/2 02:00 기록은 6/1 소속 |
| 기록 저장 | Log는 timestamp만 저장. 소속 날짜는 조회할 때마다 계산하므로 설정을 바꿔도 기록은 그대로 |
| 기간 | 목표 기간은 일·주·월. 주는 `weekStartsOn` 요일, 월은 1일의 `dayStartsAt`에 초기화 |
| 예정일 | 시작일~종료일 안 + 그날 유효한 반복 규칙에 포함 + 보관 안 됨 |
| 상태 | 휴가·건너뜀 → skipped, 예전 수동 실패 표시 → failed(새로 만들지 않음, ADR-0036), 목표 달성 → completed, 진행 중 → pending, 미달 종료 → missed. 나쁜 습관은 한도 도달 시 즉시 missed, 기간 종료 시 한도 미만이면 completed |
| 스트릭 | 연속 completed 기간 수. skipped(건너뜀·휴가)와 예정 아닌 날은 끊지도 더하지도 않음. 오늘이 pending이면 어제까지로 계산 |
| 실패 | 기록이 아니라 계산. 하루 시작 시각이 지나도록 완료·건너뜀이 아닌 날 = missed |
| 성공률 | completed ÷ (completed + missed + failed). pending·skipped 제외 |
| 일일 진행률 | 오늘 completed ÷ 오늘 예정 습관. skipped와 진행률 제외 습관은 뺀다 |

반복·목표를 바꾸면 새 RepeatPlan이 생기고, 과거 기간은 이전 계획으로 판정한다.

## 핵심 규칙 원본

[SPEC.md](../../SPEC.md) 3장(데이터 모델), 4.1~4.7절

## 코드 위치

| 파일 | 내용 |
|---|---|
| `src/domain/types.ts` | Habit, RepeatPlan, Log, DayMark, Group, Vacation, Settings 타입 |
| `src/domain/date.ts` | `logicalDate`, `timestampFor`, `periodOf` |
| `src/domain/status.ts` | `isDue`, `periods`, `streak`, `bestStreak`, `successRate`, `dailyProgress` |

## 관련 ADR

- [ADR-0002](../adr/0002-주월-횟수-목표를-goal-interval로-통일.md) 주·월 횟수 목표를 goal.interval로 통일
- [ADR-0006](../adr/0006-주월-기간의-건너뛰기와-휴가-판정.md) 주·월 기간의 건너뛰기와 휴가 판정
- [ADR-0007](../adr/0007-성공률에서-진행-중-기간만-제외.md) 성공률에서 진행 중 기간만 제외
- [ADR-0008](../adr/0008-spec-가정값-채택.md) SPEC 가정값 채택
- [ADR-0036](../adr/0036-기록-규칙-정비와-전체-초기화.md) 수동 실패 표시 삭제, 건너뛰기 사유

## 테스트

`src/domain/status.test.ts`: T01~T10, T12~T17, T52~T56 (T18 보조 그룹은 폐기, ADR-0037·ADR-0054. 루틴 그룹은 [schedule](schedule.md))
