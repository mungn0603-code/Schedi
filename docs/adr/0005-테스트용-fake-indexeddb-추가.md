# ADR-0005: 백업 테스트용 fake-indexeddb 개발 의존성 추가

- **상태**: 채택
- **날짜**: 2026-09-28

## 맥락

T11(내보내기 → 삭제 → 가져오기)은 Dexie와 IndexedDB가 필요하다. Vitest의 node 환경에는 IndexedDB가 없다.

## 결정

`fake-indexeddb`(6.2)를 devDependency로 추가하고 `src/db/backup.test.ts`에서만 `import 'fake-indexeddb/auto'`로 쓴다.

## 근거

| 대안 | 장점 | 단점 | 기각 사유 |
|---|---|---|---|
| 브라우저 E2E (Playwright) | 실제 IndexedDB | 무겁고 느림 | 단위 테스트 1건에 과함 |
| Dexie 호출 모킹 | 의존성 없음 | 트랜잭션 롤백을 검증 못 함 | 가져오기 실패 시 기존 데이터 유지가 핵심 요구 |


## 결과

앱 번들에는 포함되지 않는다.
