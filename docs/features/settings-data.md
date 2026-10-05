# 설정·데이터

## 사용법

| 구역 | 항목 |
|---|---|
| 일반 | 언어(ko/en), 테마(다크/라이트/시스템), 강조색(지금 색을 누르면 팔레트가 뜸), 하루 시작 시각, 주 시작 요일 |
| AI | Gemini API 키 입력·삭제(로그인했으면 계정에도 저장, 백업 제외, ADR-0069), 모델 선택 Pro·Flash·Flash-Lite(기본 `gemini-3.5-flash-lite`) (ADR-0038, ADR-0049) |
| 알림 | 알림 받기 켜기/끄기 (권한 요청·구독). [reminders](reminders.md) |
| 그룹 | 추가, 이름 변경(이름 누르기), 삭제(소속 루틴은 그룹 없음), 순서는 왼쪽 ≡ 끌기(놓으면 바로 저장, ADR-0050). AI로 그룹 정리: 지금 | 제안 나란히, [전체 적용/취소] (ADR-0039) |
| 휴가 | 목록·삭제, **휴가 추가** 시트: 문장(예: "다음 주 월~수 여행") → AI로 채우기 → 날짜 확인 → 저장. 키가 없으면 날짜만 고른다. 모든 습관에 적용 (ADR-0036, ADR-0042) |
| 보관된 항목 | 복원, 삭제 |
| 데이터 | JSON 내보내기, 가져오기(덮어쓰기 전 확인), 마지막 백업 일시. 7일 지나면 백업 안내(회고에도 뜬다, ADR-0056) |
| 위험 구역 | 맨 아래. 전체 초기화(확인 2번, API 키만 남김, 알림 구독 해제) (ADR-0042) |

## 백업 파일

- 이름 `habits-backup-YYYY-MM-DD.json`, 스키마 버전 포함
- 가져오기는 버전을 검사하고, 실패하면 기존 데이터를 유지
- 앱 시작 시 `navigator.storage.persist()`로 저장 공간 유지 요청
- 예전 백업 파일도 가져올 수 있다. 없어진 성취 테이블과 옛 필드는 무시된다 (ADR-0054)

## 핵심 규칙 원본

[SPEC.md](../SPEC.md) 5.7(설정), 6장(저장·백업). 성취 화면은 ADR-0026으로 없앴고 성취 테이블은 ADR-0054(Dexie v3)로 지웠다. 휴가 설정은 ADR-0036, 그룹은 ADR-0037로 되살렸다

## 코드 위치

| 파일 | 내용 |
|---|---|
| `src/features/settings/SettingsScreen.tsx` | 설정 화면 |
| `src/features/settings/GroupSuggest.tsx` | AI 그룹안 비교 시트 |
| `src/features/settings/VacationSheet.tsx` | 휴가 추가 시트 (문장 → AI 기간 채우기 → 저장) |
| `src/domain/vacationDraft.ts` | AI 휴가 기간 검사 `cleanVacation` |
| `src/services/gemini.ts` | `suggestGroups`, `draftVacation` |
| `src/domain/groupPlan.ts` | AI 그룹안 검사 `cleanGroupPlan` |
| `src/db/db.ts` | Dexie 스키마(v3)와 마이그레이션, 기본 설정값 |
| `src/db/backup.ts` | `exportData`, `importData`, `downloadBackup`, `backupStale`, `SCHEMA_VERSION` |
| `src/db/actions.ts` | 보관, 삭제, 휴가 추가·삭제, `resetAll`, 그룹 추가·삭제, `applyGroupPlan` |
| `src/store.tsx`, `src/db/load.ts` | 데이터 로드(MCP 서버와 공용), 데이터 변경 시 알림 동기화, 기기 시간대 기록 |
| `src/features/settings/AccountSection.tsx`, `McpSection.tsx` | 계정·MCP 구역 ([account-sync](account-sync.md)) |
| `src/i18n/ko.json`, `src/i18n/en.json` | 화면 문자열 |

## 관련 ADR

- [ADR-0006](../adr/0006-주월-기간의-건너뛰기와-휴가-판정.md) 주·월 기간의 건너뛰기와 휴가 판정
- [ADR-0005](../adr/0005-테스트용-fake-indexeddb-추가.md) 테스트용 fake-indexeddb
- [ADR-0036](../adr/0036-기록-규칙-정비와-전체-초기화.md) 휴가 설정 복원, 전체 초기화
- [ADR-0038](../adr/0038-ai-설정과-문장으로-루틴-채우기.md) AI 키·모델 설정
- [ADR-0049](../adr/0049-ai-모델-선택.md) 모델을 세 칸 버튼으로 고르기
- [ADR-0039](../adr/0039-주간-리캡과-ai-그룹-정리.md) AI 그룹 정리
- [ADR-0042](../adr/0042-설정-정리와-문장으로-휴가-채우기.md) 설정 정리, 문장으로 휴가 채우기

## 테스트

`src/db/backup.test.ts`: T11(내보내기 → 삭제 → 가져오기), T57(형식 오류), T58(전체 초기화), T85(백업 안내 기준) / `src/db/migrate.test.ts`: T84(v3 마이그레이션) / `src/domain/groupPlan.test.ts`: T70, `src/db/actions.test.ts`: T71(그룹안 전체 적용) / `src/domain/status.test.ts`: T14(휴가와 스트릭) / `src/domain/vacationDraft.test.ts`: T72
