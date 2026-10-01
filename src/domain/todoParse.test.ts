import { describe, expect, it } from 'vitest';
import { cleanTodos, parseTodos, tidyName } from './todoParse';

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

  it('T79 시각: 오후·저녁·밤은 12를 더하고, 이름에서 뺀다', () => {
    const r = parseTodos('내일 밤 11시까지 과제 제출\n매주 화, 목 저녁 6시 스터디\n오전 9시 30분 회의\n밤 12시 반 정리\n6시 기상\n25시 알바', T, T);
    expect(r.map((x) => [x.name, x.time])).toEqual([
      ['스터디', '18:00'],
      ['회의', '09:30'],
      ['정리', '00:30'],
      ['기상', '06:00'],
      ['25시 알바', undefined],
      ['과제 제출', '23:00'],
    ]);
    expect(r[0].days).toEqual([2, 4]);
  });

  it('T81 규칙 정리: 한 번짜리 시각은 "까지"면 마감, 아니면 미팅', () => {
    const r = parseTodos('내일 밤 11시까지 과제 제출\n오전 9시 30분 회의\n매주 화 저녁 6시 스터디', T, T);
    expect(Object.fromEntries(r.map((x) => [x.name, [x.time, x.meeting]]))).toEqual({
      스터디: ['18:00', undefined],
      회의: ['09:30', true],
      '과제 제출': ['23:00', undefined],
    });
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

describe('문장형 입력 (ADR-0020)', () => {
  it('마침표·하고·그리고로 나누고 날짜 뒤 엔·에는 제거', () => {
    expect(parseTodos('내일 은행 가야 하고 금요일에는 보고서. 목요일엔 치과 그리고 장보기', '2026-09-28', '2026-09-28')).toEqual([
      { name: '장보기', date: '2026-09-28' },
      { name: '은행 가기', date: '2026-09-29' },
      { name: '치과', date: '2026-10-01' },
      { name: '보고서', date: '2026-10-02' },
    ]);
  });
  it('번호 목록의 마침표는 나누지 않음', () => {
    expect(parseTodos('1. 은행\n2. 치과', '2026-09-28', '2026-09-28').map((x) => x.name)).toEqual(['은행', '치과']);
  });
});

describe('다음 주 요일 (ADR-0020, 월요일 시작 가정)', () => {
  const p = (text: string, today: string) => parseTodos(text, today, today)[0];
  it('월요일에 다음 주 화요일 → 8일 뒤', () => expect(p('다음 주 화요일엔 치과', '2026-09-28')).toEqual({ name: '치과', date: '2026-10-06' }));
  it('일요일에 다음 주 월요일 → 다음 날', () => expect(p('다음주 월요일 회의', '2026-09-27').date).toBe('2026-09-28'));
  it('다음 주 일요일 → 그 주 끝', () => expect(p('다음 주 일요일 청소', '2026-09-30').date).toBe('2026-10-11'));
});

describe('말끝 정리 (ADR-0021)', () => {
  it.each([
    ['은행 가야', '은행 가기'],
    ['보고서 내야 해', '보고서 내기'],
    ['약 먹어야 함', '약 먹기'],
    ['엄마한테 전화해야 돼', '엄마한테 전화하기'],
    ['영화 봐야 해요', '영화 보기'],
    ['물 마셔야지', '물 마시기'],
    ['보고서 써야 됨', '보고서 쓰기'],
    ['택배 받아야 한다', '택배 받기'],
    ['보고서 쓸 거야', '보고서 쓰기'],
    ['청소할 예정', '청소하기'],
    ['운동하기로 했어', '운동하기'],
    ['은행 가기', '은행 가기'],
    ['치과', '치과'],
    ['야', '야'],
    ['먹을 거야', '먹기'],
    ['집에 갈 곳', '집에 갈 곳'],
  ])('%s → %s', (a, b) => expect(tidyName(a)).toBe(b));
  it('문장형 입력 전체', () => {
    expect(parseTodos('내일 은행 가야 하고 금요일까지 보고서 내야 해', '2026-09-28', '2026-09-28').map((x) => x.name)).toEqual(['은행 가기', '보고서 내기']);
  });
});

describe('반복 (ADR-0026, ADR-0033)', () => {
  const ALL = [0, 1, 2, 3, 4, 5, 6];
  it('"매일"은 매일 루틴, 이름에서 뺀다', () => {
    expect(parseTodos('매일 영어 단어 외우기\n내일 은행 가기', '2026-09-28', '2026-09-28')).toEqual([
      { name: '영어 단어 외우기', date: '2026-09-28', days: ALL, routine: true },
      { name: '은행 가기', date: '2026-09-29' },
    ]);
  });
  it('"11/26까지 매주 화, 목" → 화·목 반복 일정, 종료일 11/26', () => {
    expect(parseTodos('11/26까지 매주 화, 목 천안 교육 참여', '2026-09-28', '2026-09-28')).toEqual([
      { name: '천안 교육 참여', date: '2026-11-26', days: [2, 4], until: '2026-11-26' },
    ]);
  });
  it('"매주 토요일마다" → 토', () => {
    expect(parseTodos('매주 토요일마다 강의 참석', '2026-09-28', '2026-09-28')[0].days).toEqual([6]);
  });
  it('AI 응답 반복: 잘못된 요일·시각·종료일 버림, routine은 true일 때만', () => {
    expect(
      cleanTodos(
        [
          { name: '교육', date: '2026-09-28', days: [4, 2, 2, 9, 'x'], until: '2026-11-26', time: '19:00' },
          { name: '운동', date: '2026-09-28', days: [1], routine: true, time: '25:00', until: '2026-02-31' },
          { name: '청소', date: '2026-09-28', days: [], routine: 'yes' },
        ],
        '2026-09-28',
      ),
    ).toEqual([
      { name: '운동', date: '2026-09-28', days: [1], routine: true },
      { name: '청소', date: '2026-09-28' },
      { name: '교육', date: '2026-11-26', days: [2, 4], until: '2026-11-26', time: '19:00' },
    ]);
  });
});

describe('메모 (ADR-0034, ADR-0051)', () => {
  it('요약 한 줄 + 세부 줄, 문자열만, 글머리표 정리, 600자까지', () => {
    const out = cleanTodos(
      [
        { name: '보고서 제출', date: '2026-10-09', summary: '  팀장님께 분기 보고서 제출 ', details: ['10/7(수) 초안 공유', '· 10/9(금) 최종 제출', 3, ' '] },
        { name: '운동', date: '2026-09-30', days: [1], routine: true, details: ['x'.repeat(700)] },
        { name: '청소', date: '2026-09-30', summary: 3, memo: '옛 필드' },
        { name: '교육', date: '2026-09-30', summary: '천안 ax' },
      ],
      '2026-09-30',
      '요약',
    );
    const by = Object.fromEntries(out.map((x) => [x.name, x.memo]));
    expect(by['보고서 제출']).toBe('요약: 팀장님께 분기 보고서 제출\n· 10/7(수) 초안 공유\n· 10/9(금) 최종 제출');
    expect(by['운동']?.length).toBe(600);
    expect(by['청소']).toBeUndefined();
    expect(by['교육']).toBe('요약: 천안 ax');
  });
});

describe('한 번짜리 시각 (ADR-0052)', () => {
  it('T82 AI 응답: 시각은 형식이 맞을 때만, meeting은 시각이 있고 true일 때만', () => {
    const out = cleanTodos(
      [
        { name: '미팅', date: '2026-10-02', time: '15:00', meeting: true },
        { name: '보고서', date: '2026-10-03', time: '18:00', meeting: false },
        { name: '은행', date: '2026-10-04', time: '25:00', meeting: true },
      ],
      '2026-10-01',
    );
    expect(out).toEqual([
      { name: '미팅', date: '2026-10-02', time: '15:00', meeting: true },
      { name: '보고서', date: '2026-10-03', time: '18:00' },
      { name: '은행', date: '2026-10-04' },
    ]);
  });
});
