# 에이전트

하단 맨 왼쪽 탭. 할 일을 지시하면 AI가 실행할 작업 목록을 만들고, 승인하면 한 번에 실행한다 (ADR-0064). 대화 형식은 없다.

## 사용법

1. 처음 한 번: 설정 → AI에서 Gemini API 키 입력 (ADR-0038). 키가 없으면 에이전트 화면에 설정으로 가는 링크가 보인다
2. 아래 입력창에 지시를 쓰고 **↑**. 여러 일을 한 번에 적어도 된다
3. 지시("내일 3시 치과 추가해줘", "보고서 금요일로 미뤄", "은행 다녀왔어", "보고서 단계 나눠줘", "다음 주 월~수 휴가", "운동 오늘 건너뛸게, 아파서", "은행 체크 취소", "물 3잔 마셨어", "치과 4시로", "보고서 첫 단계 끝났어", "치과 지워줘", "러닝 월수금 7시로")는 작업 목록으로 나온다. 뺄 작업은 ✕(할 일 추가는 항목별 ✕), **승인하고 실행 (N)**을 눌러야 저장된다. **취소**는 목록을 버린다
4. 바꿀 것이 없는 지시("오늘 뭐 있어?")나 앱으로 못 하는 일은 한두 문장 답만 나온다. 이어 묻기·대화 기록은 없다

### 로컬 개발에서 키 쓰기

`.env.example`을 `.env.local`로 복사하고 `VITE_GEMINI_API_KEY=`에 키를 넣은 뒤 `npm run dev`. `.env*`는 git에 올라가지 않는다. 이 값은 개발 서버에서만 쓰이고 `npm run build`(배포) 결과에는 들어가지 않는다. Vercel 환경 변수에 넣지 않는다 (넣어도 쓰이지 않고, `VITE_` 값은 원래 공개 번들에 포함되는 값이다)

## 핵심 규칙

- Gemini 함수 호출(설정의 모델, 비우면 `gemini-3.5-flash-lite`. 과부하 시 다른 무료 모델로). 모델은 기능 이름과 값만 고르고, 조회 계산과 실행은 앱이 한다
- 조회: `get_schedule(start, end)`(최대 31일, 시작이 오늘 이하이면 못 끝낸 지난 할 일 포함), `get_routines()`, `get_recap()`. 바로 계산해 모델에 돌려준다
- 지시마다 오늘~6일 뒤 일정(할 일은 `dday` 포함)과 루틴을 `[지금 기록]`으로 함께 보낸다. 그 범위 질문은 요청 1번. 생각 단계는 `low`, 3.1 Flash-Lite만 기본 그대로 (ADR-0063, ADR-0072)
- 바꾸기: `add_todos`, `complete`, `postpone`, `break_down`, `add_vacation`, `skip`·`unskip`·`undo`, `log_value`, `edit`, `add_memo`, `check_step`, `delete`, `archive`, `duplicate`, `change_routine`, `delete_vacation` (ADR-0063, 길게 누르기 메뉴와 같은 저장 함수). 조회 `get_vacations`도 있다. 인자는 `toCard`가 검사(`cleanTodos`·`cleanSteps`·`cleanVacation`)하고 작업 목록으로 보여 준다. 조회·오류만 오면 결과를 모델에 돌려준다
- 지시 하나에 요청 최대 4번. 이전 지시는 보내지 않는다. 응답에 조회·오류가 있으면 나온 작업은 모아 두고(`addCards`, 같은 작업은 한 번만) 결과를 붙여 다시 묻고, 없으면 멈춘다. 작업 호출에는 `queued`로 답한다. 여러 일이 섞인 지시는 절 단위로 나눠 빠뜨리지 말라고 프롬프트에 적는다 (ADR-0072). 함수 호출 없이 인자를 글(JSON·코드 블록)로 쓴 답(`isFakeCall`)은 보여 주지 않고 한 번 함수 호출을 강제해 다시 묻는다 (ADR-0073). 조회 응답은 호출마다 id·이름 1:1로 붙인다(Gemini 3.x 규칙). 모델 응답 parts는 생각 서명째 그대로 다시 보낸다
- `add_todos` 정리 규칙은 예전 정리하기와 같다: 제목은 짧게, 메모는 `요약: …` 한 줄 + `· …` 세부 줄(ADR-0034·ADR-0051). 반복은 요일·종료일·시각으로, 스스로 하는 습관이면 루틴·정해진 주기 일정이면 일정(ADR-0033). 날짜는 마감일, "~부터 ~까지"라고 말했을 때만 시작일, 아니면 그날 하루짜리(ADR-0015, ADR-0071). 한 번짜리 시각은 "~까지"면 마감, 아니면 미팅(ADR-0052)
- 보내는 것: 지시 글, 일정·루틴의 이름·날짜·시각·완료 여부·연속·달성률. 메모 본문·건너뛴 사유는 보내지 않는다. 무료 등급은 보낸 내용이 Google 제품 개선에 쓰일 수 있다
- 키가 없으면 기기 안 규칙 파서로 할 일만 정리해 같은 작업 목록으로: 줄바꿈·쉼표·세미콜론·문장 분리, 번호·글머리표 제거, 중복 제거, 오늘·내일·모레·요일·`10/3`·`10월 3일`·시각 인식, 말끝 명사형, "매일"(루틴)·"매주 요일"(주기 일정), 날짜순. 메모는 만들지 않음
- 튜토리얼: 첫 요청은 `add_todos`만 부르게 하고(`functionCallingConfig` mode `ANY`), AI가 실패하면 규칙 정리 목록을 함께 보여 진행을 잇는다
- 키는 이 기기 IndexedDB에만 저장, 백업 파일에서 제외

원본: [SPEC.md](../SPEC.md) 5.11절

## 코드 위치

| 파일 | 내용 |
|---|---|
| `src/features/agent/AgentScreen.tsx` | 에이전트 화면(이름, 지시, 작업 목록·승인, 아래 고정 입력창) |
| `src/db/runCard.ts` | 작업 실행. MCP 서버도 같은 함수를 쓴다 ([account-sync](account-sync.md)) |
| `src/domain/agent.ts` | 조회 결과(`scheduleView`·`routinesView`·`recapView`), 인자 검사 `toCard`, `resolveCall`, 응답 `responseOf`, 작업 모으기 `addCards` |
| `src/services/gemini.ts` | `chat`(함수 선언·시스템 지시), 다른 AI 호출(`classifyTodos`·`suggestRoutines`·`draftHabit`·`draftVacation`·`recapWeek`·`suggestGroups`·`breakDown`), `aiOf`(키·모델), 모델 대체 재시도 |
| `src/domain/todoParse.ts` | 규칙 파서 `parseTodos`, AI 응답 검사 `cleanTodos` |
| `src/db/db.ts` | v5에서 `chats` 테이블 삭제 (ADR-0064) |
| `src/db/actions.ts` | `addTodos`·`postponeTodo`·`editTodo`·`setMemo`·`setMark`·`addVacation`·`addLog` 등 |

## 관련 ADR

- [ADR-0013](../adr/0013-할-일-일괄-추가를-규칙-기반-파싱으로.md) 규칙 기반 정리
- [ADR-0014](../adr/0014-에이전트-탭과-gemini-api.md) 에이전트 탭과 Gemini API
- [ADR-0020](../adr/0020-에이전트-모델-대체와-규칙-파서-보강.md) 모델 대체와 규칙 파서 보강
- [ADR-0033](../adr/0033-에이전트-반복-일정-형식.md) 반복 요일·종료일·시각
- [ADR-0034](../adr/0034-일정-메모와-체크로만-완료.md) 메모 요약, [ADR-0051](../adr/0051-에이전트-메모를-요약과-세부-줄로.md) 요약 한 줄과 세부 줄
- [ADR-0038](../adr/0038-ai-설정과-문장으로-루틴-채우기.md) 키·모델은 설정 화면으로
- [ADR-0040](../adr/0040-에이전트-화면-마스코트와-하단-입력창.md) 하단 입력창, [ADR-0043](../adr/0043-마스코트-교체-상태-색-조정-키보드-입력창.md) 키보드 위 입력창(키보드가 열리면 탭 바 숨김)
- [ADR-0062](../adr/0062-대화형-에이전트와-함수-호출.md) 대화형 에이전트와 함수 호출, 마스코트 삭제
- [ADR-0063](../adr/0063-에이전트-속도와-기능-전체-연결.md) 이번 주 기록 함께 보내기, 생각 단계 low, 메뉴 기능 전체 연결
- [ADR-0064](../adr/0064-에이전트를-지시-승인-실행으로.md) 지시 → 승인 → 실행, 대화 형식 삭제
- [ADR-0072](../adr/0072-에이전트-여러-지시-처리.md) 여러 지시: 작업 모으기, 생각 단계 low, 프롬프트 보강
- [ADR-0073](../adr/0073-글로-쓴-함수-호출-다시-묻기.md) 글로 쓴 함수 호출은 숨기고 다시 묻기

## 테스트

`src/domain/agent.test.ts` (T92~T97, T108, T109), `src/db/actions.test.ts` (T107), `src/domain/todoParse.test.ts` (T29~T31, T36, T40, T46, T47, T50, T79, T81, T82), `src/db/backup.test.ts` (T32), `src/services/gemini.test.ts` (T66)
