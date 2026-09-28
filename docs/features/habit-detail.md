# 습관 상세

습관 하나의 기록과 지표를 보는 화면. 습관 행 길게 누르기 → 통계로 연다.

## 사용법

- 월 달력: 날짜별 상태 색상
- 지표: 현재 스트릭, 최고 스트릭, 성공률, 총합
- 기간별 그래프: 막대를 누르면 값 표시
- 기록 목록: 시각·값·메모. 수정·삭제 (진행량 줄이기는 여기서)
- 메뉴(점 3개): 편집, 복제, 삭제

## 핵심 규칙 원본

[SPEC.md](../../SPEC.md) 5.3절, 지표 계산은 4.5·4.6절

## 코드 위치

| 파일 | 내용 |
|---|---|
| `src/features/habit-detail/DetailScreen.tsx` | 상세 화면 |
| `src/components/PeriodChart.tsx` | 기간별 그래프 |
| `src/domain/status.ts` | `streak`, `bestStreak`, `successRate` |

## 관련 ADR

- [ADR-0007](../adr/0007-성공률에서-진행-중-기간만-제외.md) 성공률에서 진행 중 기간만 제외

## 테스트

지표 계산은 T04~T07 (`src/domain/status.test.ts`)
