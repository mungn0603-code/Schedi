import { describe, expect, it } from 'vitest';
import { cleanTodos, parseTodos } from './todoParse';

// 2026-09-28은 월요일
const T = '2026-09-28';

describe('parseTodos', () => {
  it('T29 글머리표·번호 제거, 빈 줄·중복 제거, 쉼표 분리', () => {
    const r = parseTodos('1. 장보기\n- 빨래\n\n• 장보기\n운동, 독서', T, T);
    expect(r.map((x) => x.name)).toEqual(['장보기', '빨래', '운동', '독서']);
    expect(r.every((x) => x.date === T)).toBe(true);
  });

  it('T30 날짜 단어 인식 후 이름에서 제거, 날짜순 정렬', () => {
    expect(parseTodos('금요일 보고서\n내일까지 은행\n치과 10/3\n오늘 청소\n10월 1일 세금', T, T)).toEqual([
      { name: '청소', date: '2026-09-28' },
      { name: '은행', date: '2026-09-29' },
      { name: '세금', date: '2026-10-01' },
      { name: '보고서', date: '2026-10-02' },
      { name: '치과', date: '2026-10-03' },
    ]);
  });

  it('오늘 요일은 오늘, 영어 단어, 잘못된 날짜는 이름에 남김', () => {
    expect(parseTodos('월요일 회의\ncall mom tomorrow\n13/40 기록', T, '2026-09-30')).toEqual([
      { name: '회의', date: T },
      { name: 'call mom', date: '2026-09-29' },
      { name: '13/40 기록', date: '2026-09-30' },
    ]);
  });

  it('단어 일부는 날짜로 보지 않음', () => {
    expect(parseTodos('일요일마다', T, T)).toEqual([{ name: '일요일마다', date: T }]);
  });
});

describe('cleanTodos', () => {
  it('T31 AI 응답 검사: 잘못된 항목 제거, 잘못된 날짜는 기본값, 중복 제거, 날짜순', () => {
    const raw = [
      { name: '  보고서  제출 ', date: '2026-10-02' },
      { name: '은행', date: '내일' },
      { name: '', date: '2026-09-29' },
      { name: 42 },
      null,
      { name: '보고서 제출', date: '2026-10-02' },
      { name: '치과', date: '2026-02-31' },
    ];
    expect(cleanTodos(raw, T)).toEqual([
      { name: '은행', date: T },
      { name: '치과', date: T },
      { name: '보고서 제출', date: '2026-10-02' },
    ]);
    expect(cleanTodos({ todos: [] }, T)).toEqual([]);
  });
});

describe('cleanTodos 시작일 (ADR-0015)', () => {
  it('T36 시작일은 마감일보다 앞일 때만 유지', () => {
    expect(
      cleanTodos(
        [
          { name: '여행 준비', start: '2026-10-05', date: '2026-10-07' },
          { name: '독서', start: '2026-10-09', date: '2026-10-07' },
          { name: '청소', start: 'x', date: '2026-10-07' },
        ],
        T,
      ),
    ).toEqual([
      { name: '여행 준비', date: '2026-10-07', start: '2026-10-05' },
      { name: '독서', date: '2026-10-07' },
      { name: '청소', date: '2026-10-07' },
    ]);
  });
});
