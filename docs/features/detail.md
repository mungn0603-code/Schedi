# 상세 화면

일정·루틴 하나의 기록과 지표를 보는 화면. 행 길게 누르기 → 통계로 연다.

## 사용법

- 월 달력: 날짜별 상태 색상
- 지표: 현재 스트릭, 최고 스트릭, 성공률, 총합
- 격자(최근 20주): 열 = 주, 행 = 요일. 진할수록 많이, 실패는 빨간 테두리, 건너뜀·휴가는 빗금 (ADR-0037)
- 기록 목록: 시각·값·메모. 수정·삭제 (진행량 줄이기는 여기서)
- 건너뛴 사유: 사유를 남긴 건너뛴 날만, 최근 순 (ADR-0036)
- 메뉴(점 3개): 편집, 복제, 삭제

## 핵심 규칙 원본

[SPEC.md](../../SPEC.md) 5.3절, 지표 계산은 4.5·4.6절

## 코드 위치

| 파일 | 내용 |
|---|---|
| `src/features/detail/DetailScreen.tsx` | 상세 화면 |
| `src/features/detail/HabitGrid.tsx` | 격자 |
| `src/domain/stats.ts` | `gridCells` |
| `src/domain/status.ts` | `streak`, `bestStreak`, `successRate` |

## 관련 ADR

- [ADR-0007](../adr/0007-성공률에서-진행-중-기간만-제외.md) 성공률에서 진행 중 기간만 제외
- [ADR-0037](../adr/0037-루틴-그룹-정렬-숨기기와-격자.md) 막대 그래프 → 격자

## 테스트

지표 계산은 T04~T07 (`src/domain/status.test.ts`), 격자는 T64 (`src/domain/stats.test.ts`)
