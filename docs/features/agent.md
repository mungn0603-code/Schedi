# 에이전트

하단 맨 왼쪽 탭. 할 일을 편하게 적으면 정리해서 일정·루틴으로 한 번에 넣는다.

## 사용법

1. 처음 한 번: [aistudio.google.com/apikey](https://aistudio.google.com/apikey)에서 Gemini API 키를 만들어 입력칸에 붙여넣고 저장
2. 글 입력 (예: "내일 은행 가야 하고 금요일까지 보고서 내야 해. 다음 주 화요일엔 치과") → **정리하기**
3. 미리보기에서 필요 없는 항목은 ✕ → **N개 추가**
4. 키를 지우려면 화면 아래 "API 키 삭제"

### 로컬 개발에서 키 쓰기

`.env.example`을 `.env.local`로 복사하고 `VITE_GEMINI_API_KEY=`에 키를 넣은 뒤 `npm run dev`. `.env*`는 git에 올라가지 않는다. 이 값은 개발 서버에서만 쓰이고 `npm run build`(배포) 결과에는 들어가지 않는다. Vercel 환경 변수에 넣지 않는다 (넣어도 쓰이지 않고, `VITE_` 값은 원래 공개 번들에 포함되는 값이다)

## 핵심 규칙

- 키가 있으면 Gemini(`gemini-3.5-flash-lite`, 과부하 시 다른 무료 모델로)가 정리. 제목은 짧게, 세부 내용은 메모로 요약(ADR-0034). "매일", "매주 화, 목" 같은 반복은 요일·종료일·시각으로, 스스로 하는 습관이면 루틴·정해진 주기 일정이면 일정으로 판단(ADR-0033). 오늘 날짜와 이번 주·다음 주 달력을 주고 상대 날짜를 실제 날짜로 바꾸게 한다. 날짜는 마감일, "~부터"가 있으면 시작일도. 날짜가 없으면 오늘 (ADR-0015)
- 키가 없거나 실패(키 오류·오프라인·사용량 초과)하면 기기 안 규칙으로 정리하고 이유를 표시
- 규칙: 줄바꿈·쉼표·세미콜론·문장 분리, 번호·글머리표 제거, 중복 제거, 오늘·내일·모레·요일·`10/3`·`10월 3일` 인식, 말끝 명사형, "매일"(루틴)·"매주 요일"(주기 일정), 날짜순. 메모는 만들지 않음
- 키는 이 기기 IndexedDB에만 저장, 백업 파일에서 제외. 정리하기를 누를 때 입력한 글만 Google로 전송. 무료 등급은 그 글이 Google 제품 개선에 쓰일 수 있다

원본: [SPEC.md](../../SPEC.md) 5.11절

## 코드 위치

| 파일 | 내용 |
|---|---|
| `src/features/agent/AgentScreen.tsx` | 에이전트 화면 |
| `src/services/gemini.ts` | Gemini 호출(`organizeTodos`·`classifyTodos`·`suggestRoutines`), 모델 대체 재시도 |
| `src/domain/todoParse.ts` | 규칙 파서 `parseTodos`, AI 응답 검사 `cleanTodos` |
| `src/db/actions.ts` | `addTodos` |

## 관련 ADR

- [ADR-0013](../adr/0013-할-일-일괄-추가를-규칙-기반-파싱으로.md) 규칙 기반 정리
- [ADR-0014](../adr/0014-에이전트-탭과-gemini-api.md) 에이전트 탭과 Gemini API
- [ADR-0020](../adr/0020-에이전트-모델-대체와-규칙-파서-보강.md) 모델 대체와 규칙 파서 보강
- [ADR-0033](../adr/0033-에이전트-반복-일정-형식.md) 반복 요일·종료일·시각
- [ADR-0034](../adr/0034-일정-메모와-체크로만-완료.md) 메모 요약

## 테스트

`src/domain/todoParse.test.ts` (T29~T31, T36, T40, T46, T47, T50), `src/db/backup.test.ts` (T32)
