# 캘린더 구독

일정 페이지 항목을 iPhone 기본 캘린더에 구독 캘린더로 띄운다. 잠금화면 캘린더 위젯으로 오늘 할 일과 다음 일정을 본다. PWA는 위젯을 직접 만들 수 없어서 이 방식을 쓴다(ADR-0053).

## 사용법

1. 설정 → 캘린더 구독 → **캘린더 구독 켜기**
2. **iPhone 캘린더에 추가** → 구독. 안 되면 **주소 복사** → iPhone 설정 → 캘린더 → 계정 → 계정 추가 → 기타 → 구독 캘린더 추가
3. 잠금화면 길게 누르기 → 사용자화 → 위젯 → 캘린더
4. 끄기: 설정의 **끄기**(서버 사본 삭제). iPhone 쪽 구독은 설정 → 캘린더 → 계정에서 지운다

## 핵심 규칙

- 범위: 오늘부터 14일. 할 일과 주기 일정만. 루틴, 완료·건너뜀, 보관, 기한 지난 할 일은 뺀다
- 미팅은 시작부터 1시간, 시각 있는 마감은 그 시각("~ 마감"), 시각 없으면 하루 종일. 주기 일정은 리마인더 첫 시각이 있으면 그 시각
- 알림은 넣지 않는다. 알림은 푸시가 맡는다([reminders](reminders.md), ADR-0052)
- 앱에서 데이터가 바뀌면 1.5초 뒤 서버에 올린다. iPhone이 언제 다시 읽어 갈지는 iOS가 정한다

## 구조

```
[앱] 데이터 변경 → calendarIcs(.ics 생성) → POST { token, ics }
                                                  ▼
                         [calendar-feed] Edge Function ──▶ calendar_feeds 테이블
                                                  ▲
[iPhone 캘린더] webcal://…/calendar-feed?token=… ─┘ GET (없는 토큰은 빈 캘린더)
```

## 서버로 가는 데이터

14일치 일정 이름·날짜·시각. 메모·기록은 보내지 않는다. 주소의 토큰을 아는 사람은 누구나 읽을 수 있다.

## 코드 위치

| 파일 | 내용 |
|---|---|
| `src/domain/calendar.ts` | `calendarIcs`: 일정 → .ics (RFC 5545, 75바이트 줄 접기) |
| `src/services/calendar.ts` | `syncCalendar`, `deleteCalendar`, `feedUrl` |
| `src/store.tsx` | 데이터 변경 시 동기화 |
| `src/features/settings/SettingsScreen.tsx` | 캘린더 구독 칸 |
| `supabase/functions/calendar-feed/index.ts` | 저장(POST)·제공(GET)·삭제(DELETE) |
| `supabase/migrations/20261001000000_calendar.sql` | `calendar_feeds` 테이블, RLS |

## 관련 ADR

- [ADR-0053](../adr/0053-캘린더-구독-피드로-잠금화면에-일정.md) 캘린더 구독 피드
- [ADR-0052](../adr/0052-할-일-시각과-미팅-마감-알림.md) 할 일 시각(미팅·마감)
- [ADR-0012](../adr/0012-supabase-푸시-알림-서버-도입.md) Supabase 서버

## 테스트

`src/domain/calendar.test.ts`: T83

## 실기기 검증 기록

| 날짜 | 기기 | 결과 |
|---|---|---|
| | | |
