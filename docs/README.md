# docs: 문서 지도

처음 보는 사람은 위에서부터 순서대로 읽는다.

| 순서 | 문서 | 무엇을 답하나 |
|---|---|---|
| 1 | [../README.md](../README.md) | 무엇을 만드는가, 구조 한눈에 |
| 2 | [HANDOFF](HANDOFF.md) | 지금 어디까지 됐고 무엇이 남았나 (현재 상태의 단일 출처) |
| 3 | [FILE_GUIDE](FILE_GUIDE.md) | 어느 파일이 무엇을 하나 |
| 4 | [features/](features/README.md) | 기능마다 사용법·규칙·코드 위치 |
| 5 | [../SPEC.md](../SPEC.md) | 정확한 동작 규칙과 테스트 케이스 (명세 정본) |
| 6 | [adr/](adr/README.md) | 왜 그렇게 정했나 (결정 기록 68개) |
| 7 | [PROJECT_LOG](PROJECT_LOG.md) | 날짜별로 무엇을 했나 |
| – | [qa/iphone-checklist](qa/iphone-checklist.md) | iPhone 실기기 점검표 |

## 문서끼리의 약속

- **SPEC은 지금 동작만** 적는다. 바뀐 이유는 ADR에 적는다
- **HANDOFF는 지금 상태만** 적는다. 지난 일은 PROJECT_LOG에 적는다
- **ADR은 고치지 않는다.** 뒤집을 때는 새 ADR을 쓰고, 옛 파일의 상태만 바꾼다
- 기능 문서와 FILE_GUIDE는 코드 위치가 바뀌면 함께 고친다
- 문서와 코드가 다르면 SPEC이 맞다. SPEC과 ADR이 다르면 번호가 큰 ADR이 맞다
