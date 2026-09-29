# 설정·데이터

## 사용법

| 구역 | 항목 |
|---|---|
| 일반 | 언어(ko/en), 테마(다크/라이트/시스템), 강조색, 하루 시작 시각, 주 시작 요일 |
| 알림 | 알림 받기 켜기/끄기 (권한 요청·구독). [reminders](reminders.md) |
| 보관된 항목 | 복원, 삭제 |
| 데이터 | JSON 내보내기, 가져오기(덮어쓰기 전 확인), 마지막 백업 일시. 7일 지나면 백업 안내 |

## 백업 파일

- 이름 `habits-backup-YYYY-MM-DD.json`, 스키마 버전 포함
- 가져오기는 버전을 검사하고, 실패하면 기존 데이터를 유지
- 앱 시작 시 `navigator.storage.persist()`로 저장 공간 유지 요청

## 핵심 규칙 원본

[SPEC.md](../../SPEC.md) 5.7(설정), 6장(저장·백업). 그룹·휴가·성취 화면은 ADR-0026으로 없앴다(데이터는 보존, 예전 휴가는 계속 적용)

## 코드 위치

| 파일 | 내용 |
|---|---|
| `src/features/settings/SettingsScreen.tsx` | 설정 화면 |
| `src/db/db.ts` | Dexie 스키마, 기본 설정값 |
| `src/db/backup.ts` | `exportData`, `importData`, `SCHEMA_VERSION` |
| `src/db/actions.ts` | 보관, 삭제 |
| `src/store.tsx` | 데이터 로드, 데이터 변경 시 알림 동기화 |
| `src/i18n/ko.json`, `src/i18n/en.json` | 화면 문자열 |

## 관련 ADR

- [ADR-0006](../adr/0006-주월-기간의-건너뛰기와-휴가-판정.md) 주·월 기간의 건너뛰기와 휴가 판정
- [ADR-0005](../adr/0005-테스트용-fake-indexeddb-추가.md) 테스트용 fake-indexeddb

## 테스트

`src/db/backup.test.ts`: T11(내보내기 → 삭제 → 가져오기) / `src/domain/status.test.ts`: T14(휴가와 스트릭)
