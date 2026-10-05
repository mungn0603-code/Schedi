# ADR-0065: 여러 사용자 지원을 위해 Supabase Auth(Google 로그인)와 서버 저장 도입

- **상태**: 채택 (결정 6 "푸시·피드를 user_id로"는 ADR-0068로 대체됨, 결정 7 "키는 기기에만"은 ADR-0069로 대체됨)
- **날짜**: 2026-10-05
- **대체**: ADR-0001의 "서버·로그인 없음, 데이터는 기기 안에만" 부분

## 맥락

사용자는 Schedi를 여러 명이 쓰게 하고 천안 AX 개인 프로젝트로 제출하기로 했다(2026-10-05). 외부 AI(Claude 등)가 MCP로 일정을 읽고 쓰게 하는 것도 목표다(ADR-0067). 데이터가 기기에만 있으면 둘 다 할 수 없다.

고정 조건: Supabase 무료 플랜 프로젝트 `habitty-push`가 이미 있다(ADR-0012). 사용자는 Google 로그인을 골랐다. 마감은 1달 이상 남았다.

조사(2026-10-05):
- 홈 화면 PWA에서 `signInWithOAuth` 리다이렉트를 쓰면 Safari로 빠져나가 세션이 앱에 돌아오지 않는다는 보고가 많다. Supabase 공식 문서에는 언급이 없다(근거: 커뮤니티 보고).
- Supabase는 Google Identity Services(GIS)가 준 ID 토큰을 `signInWithIdToken({ provider: 'google', token, nonce })`로 받는 방식을 공식 지원한다. 리다이렉트가 없다. https://supabase.com/docs/guides/auth/social-login/auth-google#google-pre-built
- 기본 범위(openid, email, profile)만 쓰면 Google의 전체 앱 검증은 필요 없다. 동의 화면에 앱 이름·로고를 보이려면 브랜드 검증과 개인정보 처리방침 주소가 필요하다. https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification

## 결정

1. **로그인**: Supabase Auth의 Google 제공자. 화면에는 GIS 버튼을 두고, 받은 ID 토큰과 nonce를 `signInWithIdToken`에 넘긴다(nonce는 SHA-256 해시를 Google에, 원문을 Supabase에).
2. **로그인 전에도 쓸 수 있다**: 로그인하지 않으면 지금처럼 기기에만 저장한다. 로그인하면 동기화가 켜진다(ADR-0066). 처음 써 보는 사람과 심사위원이 바로 써 볼 수 있게 하기 위해서다.
3. **첫 로그인**: 기기에 데이터가 있고 서버가 비었으면 전부 올린다. 둘 다 있으면 "합치기 / 서버 것만 쓰기"를 묻는다.
4. **로그아웃**: 못 올린 변경이 있으면 경고한다. 로그아웃하면 기기 데이터를 지운다(다음 사람이 보지 못하게).
5. **계정 삭제**: 설정에서 서버 데이터와 계정을 지운다.
6. **서버 접근 제한**: 사용자 데이터 테이블은 모두 RLS `user_id = auth.uid()`. 푸시(ADR-0012)·캘린더 피드(ADR-0053)는 기기 UUID 대신 `user_id`로 묶는다. 발송 규칙은 지금처럼 앱이 계산한다.
7. **Gemini 키**: 지금처럼 사용자가 각자 넣고 기기에만 둔다(ADR-0014). 서버로 보내지 않는다.
8. **개인정보 처리방침 페이지**를 앱 안에 둔다(Google 동의 화면, 제출 자료).

## 근거

| 대안 | 장점 | 단점 | 기각 사유 |
|---|---|---|---|
| `signInWithOAuth` 리다이렉트 | 코드가 가장 짧음 | 홈 화면 PWA에서 세션이 돌아오지 않는다는 보고 | 주 사용 환경이 홈 화면 PWA |
| 이메일 6자리 코드 | PWA 안에서 끝남 | 메일 확인 단계 | 사용자가 Google을 고름 |
| 로그인 필수 | 데이터 경로가 하나 | 처음 써 볼 때 장벽 | 심사·체험에 불리 |
| 서버 없이 유지 | 지금 그대로 | 여러 사용자·MCP 불가 | 목표 불충족 |

## 결과

- 일정·루틴·기록·메모가 Supabase에 저장된다. 지금까지는 기기 밖으로 나가지 않던 데이터다. 처리방침에 적는다.
- GIS 버튼·팝업이 홈 화면 PWA 안에서 제대로 뜨는지는 공식 문서로 확인하지 못했다. **Phase 22에서 iPhone 실기기로 가장 먼저 확인한다.** 안 되면 이메일 6자리 코드를 함께 둔다.
- Google Cloud 콘솔에서 OAuth 클라이언트를 만들고 Supabase에 Google 제공자를 켜는 일은 사용자 계정으로 해야 한다.
- Supabase 무료 플랜 한도(DB 500MB, 월간 활성 사용자 등)에 묶인다. 한도 수치는 도입 시점에 다시 확인한다.
- CLAUDE.md 1장(사용자 1명)·2장(저장소)·6장(서버·계정 금지)을 고친다.
