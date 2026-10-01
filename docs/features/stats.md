# 통계

카드뉴스처럼 한 화면에 모아 보는 탭.

## 사용법

- 기간: 최근 7·28·90일 (기본 7일, ADR-0043)
- 선택 카드: **전체** → **할 일** → 반복 항목별
- 오른쪽 위 **리캡**: 지난주 루틴 리캡 시트(달성률·건너뜀·사유, AI 요약·일정 변경 제안 [적용/무시]). 매주 처음 앱을 열 때 한 번 자동으로 뜬다 (ADR-0039)
- 리캡 시트는 백업한 적이 없거나 7일이 넘었으면 안내와 **JSON 내보내기** 버튼을 보여 준다. 지난주 루틴이 없어도 백업이 밀렸으면 그 주에 한 번 뜬다 (ADR-0056)
- 완료 시간대 차트는 CSS 막대 24개다. 차트 라이브러리를 쓰지 않는다 (ADR-0055)

| 보기 | 카드 |
|---|---|
| 전체 / 반복 항목 | 완료율(총 N회 중 M회), 연속 기록, 완료 시간대(아침·오후·저녁·밤), 날짜별 완료도 달력(날짜 누르면 그날 한 일) |
| 전체만 | 한 일 정리(AI 카테고리, 누르면 항목), SNS·수면(단축어 기록, 설정 안내) |
| 할 일 | 완료율, 마감 남은 할 일(D-day), 놓친 할 일, 완료한 할 일(주기 일정 회차 포함, 누르면 메모 시트), 한 일 정리 |

## 핵심 규칙 원본

[SPEC.md](../../SPEC.md) 5.4, 5.8절과 ADR-0027·0028·0031·0035

## 코드 위치

| 파일 | 내용 |
|---|---|
| `src/features/stats/StatsScreen.tsx` | 화면, 전체·반복 항목 카드, 날짜 시트 |
| `src/features/stats/TodoStats.tsx` | 할 일 보기 |
| `src/features/stats/CategoryCard.tsx` | 한 일 정리 (Gemini 분류) |
| `src/features/stats/LifeCard.tsx` | SNS·수면, 단축어 설정 안내 |
| `src/features/stats/DoneList.tsx` | 한 일 목록 시트 내용 |
| `src/domain/stats.ts` | `rangeRate`, `dayRatio`, `hourCounts`, `dayPart`, `doneOnDay`, `todoSummary` |
| `src/domain/categories.ts` | `doneTodos`, `cleanCategories`, `byCategory` |
| `src/components/RecapSheet.tsx` | 주간 리캡 시트 (앱 시작 시 자동, 통계에서 다시 열기) |
| `src/domain/recap.ts` | `weekRecap`, `weekKey`, AI 응답 검사 `cleanRecap` |
| `src/domain/events.ts` | 단축어 기록 파싱, `appMinutes`, `sleepAverage` |

## 관련 ADR

- [ADR-0018](../adr/0018-일정-연속-달성.md) 연속 달성
- [ADR-0025](../adr/0025-단축어-기록-수신과-sns-수면-통계.md) 단축어 기록, [ADR-0029](../adr/0029-sns-수면-설정-안내.md) 설정 안내
- [ADR-0027](../adr/0027-통계-카드뉴스.md) 카드뉴스, [ADR-0028](../adr/0028-한-일-ai-분류.md) AI 분류, [ADR-0031](../adr/0031-행-ui-정리와-통계-한-일-보기.md) 한 일 보기, [ADR-0035](../adr/0035-통계-할-일-보기.md) 할 일 보기
- [ADR-0039](../adr/0039-주간-리캡과-ai-그룹-정리.md) 주간 리캡·일정 변경 제안, [ADR-0056](../adr/0056-주간-리캡에서-백업-권하기.md) 리캡에서 백업 권하기
- [ADR-0055](../adr/0055-recharts를-빼고-css-막대로.md) Recharts 제거

## 테스트

`src/domain/stats.test.ts` (T41~T43, T48, T51), `src/domain/categories.test.ts` (T44), `src/domain/events.test.ts`, `src/domain/recap.test.ts` (T67~T68), `src/db/actions.test.ts` (T69)
