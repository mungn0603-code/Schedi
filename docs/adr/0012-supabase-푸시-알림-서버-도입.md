# ADR-0012: 리마인더용 푸시 알림 서버로 Supabase 무료 플랜 도입

- **상태**: 채택
- **날짜**: 2026-09-28
- **대체**: ADR-0004

## 맥락

사용자가 원본 앱의 "개인화된 리마인더"를 요청하고, 서버를 두는 안을 골랐다(2026-09-28). 앱이 닫혀 있을 때 iPhone에 알림을 보내려면 Web Push를 보낼 서버와 예약 실행이 필요하다. CLAUDE.md 6장은 서버를 금지했었다.

공식 문서로 확인한 제약:
- Vercel Hobby cron: 하루 1회, 실행 시각 ±59분 (https://vercel.com/docs/cron-jobs/usage-and-pricing)
- GitHub Actions schedule: 최소 5분, 부하 시 지연·누락. 비공개 저장소는 무료 사용 시간 한도 (https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows)

## 결정

Supabase 무료 프로젝트 `habitty-push`(ap-northeast-2)를 둔다.

- 앱: 향후 14일 알림 목록을 계산해(`src/domain/reminders.ts`) 데이터가 바뀔 때마다 `push-sync` 함수로 통째로 교체
- 서버: `pg_cron`이 5분마다 `push-send` 함수를 호출, 발송 시각이 지난 알림을 VAPID 서명 Web Push(`npm:web-push`)로 발송
- 인증: 앱은 무작위 UUID(device_id)를 비밀값으로 쓴다. `push-send`는 DB에 저장한 cron 비밀값을 요구한다. 테이블은 RLS만 켜고 정책을 두지 않아 서비스 롤(함수)만 접근
- 비밀값(VAPID 비공개 키, cron 비밀)은 저장소에 두지 않고 `push_config` 테이블에만 둔다
- VAPID 연락처는 이메일 대신 사이트 주소
- 일시중지 방지: 하루 한 번 GitHub Actions가 상태 확인 GET을 호출 (Supabase 문서가 어떤 요청이 활동으로 인정되는지 명시하지 않아 보수적으로 추가)

## 근거

| 대안 | 장점 | 단점 | 기각 사유 |
|---|---|---|---|
| Vercel 함수 + Vercel cron | 배포처 하나 | Hobby는 하루 1회 | 시각 지정 불가 |
| Vercel 함수 + GitHub Actions cron | 추가 서비스 없음 | 지연·누락, 비공개 저장소 시간 한도 | 알림 신뢰성 |
| Vercel 함수 + 외부 cron 서비스 + Redis | 분 단위 | 계정 2개 추가 | Supabase 하나로 충족 |
| 서버 없이 앱 실행 중 알림 | 데이터 전송 없음 | 닫혀 있으면 안 옴 | 리마인더 목적 불충족 |

서버에 발송 규칙을 두지 않고 앱이 계산한 목록만 보내게 해서, 예정일·휴가·그룹·완료 판정 로직을 도메인 코드 한 곳에만 둔다.

## 결과

- 알림 켠 습관의 아이콘·이름·발송 시각과 푸시 구독 정보가 Supabase에 저장된다. 기록·통계는 기기에만 남는다
- 앱을 14일 넘게 열지 않으면 알림이 끊긴다. 발송은 최대 5분(+ 함수 실행 시간) 늦을 수 있다
- device_id를 모르는 제3자는 남의 알림을 바꿀 수 없지만, 새 기기 행을 만들어 저장 공간을 쓸 수는 있다(요청당 1,000건 제한). 개인용이라 감수한다
- 실제 iPhone 도착은 사용자 기기에서만 확인할 수 있다
