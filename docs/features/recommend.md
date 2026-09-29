# 추천

새 루틴을 고를 때 쓰는 탭.

## 사용법

1. 위 한 줄 막대의 **AI 추천 받기**: 지금 루틴 이름과 최근 28일에 끝낸 일정 이름만 Gemini로 보내 최대 8개를 받는다
2. 목록에서 **추가** → 바로 루틴으로 저장 (고치려면 길게 누르기 → 편집)
3. 키가 없으면 내장 목록(좋은 습관 템플릿)을 보여 준다

## 핵심 규칙

규칙 검증(`cleanSuggestions`): 이름 1~30자이고 기존 이름과 겹치지 않음, 이모지 4자 이하(아니면 ✨), 요일 0~6(틀리면 매일), 단위 check·count·minutes(틀리면 check), 하루 목표 1~600 정수(아니면 1), 이유 80자, 최대 8개.

## 코드 위치

| 파일 | 내용 |
|---|---|
| `src/features/recommend/RecommendScreen.tsx` | 추천 화면 |
| `src/domain/recommend.ts` | `cleanSuggestions`, 내장 목록 `CATALOG` |
| `src/services/gemini.ts` | `suggestRoutines` |

## 관련 ADR

- [ADR-0010](../adr/0010-추천을-기기-안-규칙-기반으로.md) 내장 목록 (대체됨)
- [ADR-0032](../adr/0032-ai-루틴-추천.md) AI 추천 + 규칙 검증

## 테스트

`src/domain/recommend.test.ts` (T49)
