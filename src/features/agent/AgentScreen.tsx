import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { aiOf, chat, MAX_INPUT, type AgentError } from '../../services/gemini';
import { md } from '../../components/format';
import { db, uid } from '../../db/db';
import {
  addLog, addTodos, addVacation, applyChange, clearChats, deleteHabit, deleteLogs, deleteVacation, duplicateHabit, editTodo,
  postponeTodo, saveChat, setArchived, setMark, setMemo, trimChats,
} from '../../db/actions';
import { resolveCall, snapshot, textOf, toContents, type AgentData, type Call, type Card, type ChatMsg, type Part } from '../../domain/agent';
import { logicalDate, timestampFor } from '../../domain/date';
import { periodAt } from '../../domain/status';
import { appendSteps, toggleStep } from '../../domain/steps';
import { parseTodos } from '../../domain/todoParse';
import { useNav } from '../../nav';
import { useStore } from '../../store';

const MAX_ROUNDS = 4; // 조회 → 답까지 한 질문에 부르는 최대 요청 수

// 에이전트 탭 (ADR-0062): 대화로 조회·요약·계획하고, 추가·완료·미루기는 확인 카드로 (SPEC 5.11)
// 키가 없으면 기기 안 규칙으로 할 일만 정리한다 (ADR-0013)
export function AgentScreen({ draft = '' }: { draft?: string }) {
  const { t, i18n } = useTranslation();
  const s = useStore();
  const nav = useNav();
  const key = aiOf(s.settings);
  const today = s.ctx.today;
  const tour = !!draft;
  const [text, setText] = useState(draft); // 튜토리얼은 예시 문장을 채워 둔다 (ADR-0044)
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [busy, setBusy] = useState(false);
  const vp = useViewport();
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const lastTs = useRef(0); // 같은 분에 쓴 말도 순서가 유지되게 1씩 늘린다

  // 튜토리얼은 이번에 쓴 것만 보여 준다 (밝힐 카드가 예전 대화와 섞이지 않게)
  useEffect(() => {
    if (!tour)
      db.chats.orderBy('ts').toArray().then((xs) => {
        lastTs.current = Math.max(lastTs.current, xs[xs.length - 1]?.ts ?? 0);
        setMsgs(xs);
      });
  }, [tour]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [msgs, busy]);

  const data: AgentData = { list: s.list, vacations: s.vacations, ctx: s.ctx, byId: s.byId };
  const mk = (role: ChatMsg['role'], parts: Part[], extra?: Partial<ChatMsg>): ChatMsg => ({
    id: uid(),
    ts: (lastTs.current = Math.max(s.now, lastTs.current + 1)),
    role,
    parts,
    ...extra,
  });

  const send = async (said: string) => {
    if (!said.trim() || busy) return;
    let list = [...msgs, mk('user', [{ text: said.slice(0, MAX_INPUT) }])];
    const save = async (m: ChatMsg) => {
      list = [...list.filter((x) => x.id !== m.id), m];
      setMsgs(list);
      await saveChat(m);
    };
    await save(list[list.length - 1]);
    setText('');
    // 기기 안 규칙으로 할 일만 정리 (키가 없을 때, 튜토리얼에서 AI가 실패했을 때)
    const byRules = (note?: string) => {
      const items = parseTodos(said, today, today);
      return save(
        mk('model', note || !items.length ? [{ text: note ?? t('agent.none') }] : [], {
          local: true,
          ...(items.length ? { calls: [{ name: 'add_todos', card: { kind: 'todos', items }, state: 'pending' }] } : {}),
        }),
      );
    };
    if (!key) {
      await byRules();
      await trimChats();
      return;
    }
    setBusy(true);
    try {
      for (let round = 0; round < MAX_ROUNDS; round++) {
        const parts = await chat(key, {
          contents: toContents(list),
          today,
          weekStartsOn: s.ctx.weekStartsOn,
          lang: i18n.language,
          nickname: s.settings.nickname,
          force: tour && round === 0 ? 'add_todos' : undefined,
          context: snapshot(data),
        });
        const calls = parts
          .flatMap((p) => (p.functionCall ? [p.functionCall as Record<string, unknown>] : []))
          .map((fc) => resolveCall(fc, data, t('agent.summaryLabel')));
        await save(mk('model', parts, calls.length ? { calls } : {}));
        // 확인 카드가 나오면 사용자가 누를 때까지 멈춘다. 결과는 다음 질문과 함께 보낸다
        if (!calls.length || calls.some((c) => c.card)) break;
      }
    } catch (e) {
      const note = t(`agent.fail.${e as AgentError}`);
      await (tour ? byRules(note) : save(mk('model', [{ text: note }], { local: true })));
    } finally {
      setBusy(false);
      await trimChats();
    }
  };

  const setCall = async (m: ChatMsg, i: number, c: Call) => {
    const next = { ...m, calls: m.calls!.map((x, j) => (j === i ? c : x)) };
    setMsgs((xs) => xs.map((x) => (x.id === m.id ? next : x)));
    await saveChat(next);
  };

  const confirm = async (m: ChatMsg, i: number) => {
    const c = m.calls![i];
    await s.run(() => apply(c.card!));
    await setCall(m, i, { ...c, state: 'done' });
  };

  const apply = async (card: Card) => {
    if (card.kind === 'todos') {
      const order = s.habits.length ? Math.max(...s.habits.map((h) => h.order)) + 1 : 0;
      return addTodos(card.items, order, s.now, today);
    }
    if (card.kind === 'complete') {
      for (const { id } of card.items) {
        const hd = s.byId.get(id);
        if (!hd) continue;
        const p = periodAt(hd, s.vacations, s.ctx, hd.habit.type === 'todo' ? hd.habit.startsOn : today);
        if (p && p.status !== 'completed') await addLog(id, timestampFor(today, s.ctx.dayStartsAt, today, s.now), p.plan.goal.value - p.sum);
      }
      return;
    }
    const memo = 'id' in card ? (s.byId.get(card.id)?.habit.memo ?? '') : '';
    const ts = 'date' in card ? timestampFor(card.date, s.ctx.dayStartsAt, today, s.now) : s.now;
    switch (card.kind) {
      case 'postpone': return postponeTodo(card.id, card.date);
      case 'steps': return setMemo(card.id, appendSteps(memo, card.steps));
      case 'vacation': return addVacation(card.start, card.end);
      case 'deleteVacation': return deleteVacation(card.id);
      case 'skip': return setMark(card.id, card.date, 'skipped', card.note);
      case 'unskip': return setMark(card.id, card.date, null);
      case 'undo': {
        // 그날 기록과 표시를 지운다. 할 일은 어느 날 기록이든 전부 (길게 누르기 메뉴의 초기화와 같음, ADR-0015)
        const hd = s.byId.get(card.id);
        if (!hd) return;
        const logs = hd.habit.type === 'todo' ? hd.logs : hd.logs.filter((l) => logicalDate(l.timestamp, s.ctx.dayStartsAt) === card.date);
        await deleteLogs(logs.map((l) => l.id));
        return setMark(card.id, card.date, null);
      }
      case 'log': return addLog(card.id, ts, card.value);
      case 'edit': return editTodo(card.id, card.patch);
      case 'memo': return setMemo(card.id, `${memo}\n${card.text}`.trim());
      case 'step': return setMemo(card.id, toggleStep(memo, card.index));
      case 'delete': return deleteHabit(card.id);
      case 'duplicate': return duplicateHabit(card.id, t('menu.copySuffix'));
      case 'archive': return setArchived(card.id, card.archived);
      case 'routine': {
        const hd = s.byId.get(card.id);
        return hd && applyChange(hd, card.change, today);
      }
    }
  };

  const reset = async () => {
    setMsgs([]);
    setText('');
    if (!tour) await clearChats();
  };

  // 칩: 묻는 칩은 바로 보내고, 추가 칩은 예시 문장을 채워 고칠 수 있게 둔다
  const fill = () => {
    setText(t('agent.chip.addText'));
    input.current?.focus();
  };
  const chips = key
    ? [
        { icon: <IconSearch />, label: t('agent.chip.today') },
        { icon: <IconPlus />, label: t('agent.chip.add'), fill: true },
        { icon: <IconNote />, label: t('agent.chip.summary') },
        { icon: <IconPlan />, label: t('agent.chip.plan') },
      ]
    : [];

  // 위 이름, 가운데 대화, 입력창은 아래 (ADR-0040). 키보드가 올라와도 입력창이 키보드 바로 위에 붙는다 (ADR-0043)
  return (
    <div className="agent-screen" style={vp ?? undefined}>
      <header className="agent-top">
        <span />
        <span className="agent-name">{t('agent.name')}</span>
        <div className="topbar-side right">
          {(text || msgs.length > 0) && <button className="text-btn" onClick={reset}>{t('agent.new')}</button>}
        </div>
      </header>
      <main className="content agent">
        {!key && (
          <section className="card">
            <p className="hint">
              {t('ai.needKey')}{' '}
              <button className="link-btn" onClick={() => nav.setTab('settings')}>{t('ai.goSettings')}</button>
            </p>
            <p className="hint">{t('agent.noKey')}</p>
          </section>
        )}
        {!msgs.length && !busy && (
          <div className="agent-empty">
            <p>{t('agent.greet', { name: s.settings.nickname, context: s.settings.nickname ? 'name' : undefined })}</p>
            {!key && <p className="hint">{t('agent.example')}</p>}
          </div>
        )}
        {msgs.filter((m) => textOf(m.parts) || m.calls?.some((c) => c.card)).map((m) => (
          <div key={m.id} className={`msg ${m.role}`}>
            {textOf(m.parts) && <p className="bubble">{textOf(m.parts)}</p>}
            {m.calls?.map((c, i) =>
              c.card ? (
                <CardView
                  key={i}
                  card={c.card}
                  state={c.state ?? 'pending'}
                  onEdit={(card) => setCall(m, i, { ...c, card })}
                  onOk={() => confirm(m, i)}
                  onCancel={() => setCall(m, i, { ...c, state: 'cancelled' })}
                />
              ) : null,
            )}
          </div>
        ))}
        {busy && <p className="hint msg model">{t('agent.thinking')}</p>}
        <div ref={end} />
      </main>
      {!msgs.length && !busy && !text && chips.length > 0 && (
        <div className="agent-chips">
          {chips.map((c) => (
            <button key={c.label} className="agent-chip" onClick={() => (c.fill ? fill() : send(c.label))}>
              {c.icon}
              {c.label}
            </button>
          ))}
        </div>
      )}
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
      >
        <textarea
          ref={input}
          rows={2}
          maxLength={MAX_INPUT}
          placeholder={t('agent.placeholder')}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button className="send-btn" data-tour="agent-send" disabled={!text.trim() || busy} aria-label={t('agent.send')}>↑</button>
      </form>
    </div>
  );
}

// 확인 카드. 할 일 추가는 항목별 ✕로 고칠 수 있다
function CardView({ card, state, onEdit, onOk, onCancel }: {
  card: Card;
  state: NonNullable<Call['state']>;
  onEdit: (c: Card) => void;
  onOk: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const open = state === 'pending';
  const range = (a: string, b: string) => (a === b ? md(a) : `${md(a)}~${md(b)}`);
  const body =
    card.kind === 'todos' ? (
      <ul className="agent-list">
        {card.items.map((x, i) => (
          <li key={`${x.date}|${x.name}`}>
            <span>
              {x.name}
              {x.memo && <small className="agent-memo">{x.memo}</small>}
            </span>
            <small>
              {x.days
                ? [
                    t(x.routine ? 'agent.routine' : 'agent.recurring'),
                    x.days.length === 7 ? t('rule.daily') : x.days.map((d) => t(`dow.${d}`)).join('·'),
                    x.until && `~${md(x.until)}`,
                    x.time,
                  ].filter(Boolean).join(' ')
                : [x.start ? range(x.start, x.date) : md(x.date), x.time].filter(Boolean).join(' ')}
            </small>
            {open && (
              <button
                className="icon-btn"
                aria-label={t('menu.delete')}
                onClick={() => {
                  const items = card.items.filter((_, j) => j !== i);
                  if (items.length) onEdit({ ...card, items });
                  else onCancel();
                }}
              >
                ✕
              </button>
            )}
          </li>
        ))}
      </ul>
    ) : card.kind === 'complete' ? (
      <p>{t('agent.card.complete', { names: card.items.map((x) => x.name).join(', ') })}</p>
    ) : card.kind === 'postpone' ? (
      <p>{t('agent.card.postpone', { name: card.name, date: md(card.date) })}</p>
    ) : card.kind === 'steps' ? (
      <>
        <p>{t('agent.card.steps', { name: card.name })}</p>
        <ul className="agent-steps">{card.steps.map((x) => <li key={x}>{x}</li>)}</ul>
      </>
    ) : card.kind === 'vacation' || card.kind === 'deleteVacation' ? (
      <p>{t(`agent.card.${card.kind}`, { range: range(card.start, card.end) })}</p>
    ) : card.kind === 'edit' ? (
      <>
        <p>{t('agent.card.edit', { name: card.name })}</p>
        <ul className="agent-steps">
          {card.patch.name && <li>{t('agent.field.name', { v: card.patch.name })}</li>}
          {card.patch.start && <li>{t('agent.field.start', { v: md(card.patch.start) })}</li>}
          {card.patch.date && <li>{t('agent.field.date', { v: md(card.patch.date) })}</li>}
          {card.patch.time !== undefined && <li>{card.patch.time ? t('agent.field.time', { v: card.patch.time }) : t('agent.field.noTime')}</li>}
          {card.patch.meeting !== undefined && <li>{t(card.patch.meeting ? 'agent.field.meeting' : 'agent.field.deadline')}</li>}
        </ul>
      </>
    ) : card.kind === 'routine' ? (
      <>
        <p>{t('agent.card.routine', { name: card.name })}</p>
        <ul className="agent-steps">
          {card.change.days && <li>{card.change.days.length === 7 ? t('rule.daily') : card.change.days.map((d) => t(`dow.${d}`)).join('·')}</li>}
          {card.change.time && <li>{t('agent.field.time', { v: card.change.time })}</li>}
          {card.change.goal && <li>{t('agent.field.goal', { v: card.change.goal })}</li>}
        </ul>
      </>
    ) : (
      // skip·unskip·undo·log·memo·step·delete·duplicate·archive: 한 줄
      <p>
        {t(`agent.card.${card.kind === 'archive' && !card.archived ? 'unarchive' : card.kind}`, {
          ...card,
          date: 'date' in card ? md(card.date) : '',
        })}
      </p>
    );
  return (
    <section className="card agent-card">
      {body}
      {open ? (
        <div className="agent-card-actions">
          <button className="text-btn muted" onClick={onCancel}>{t('agent.card.cancel')}</button>
          <button className={`btn ${card.kind === 'delete' ? 'danger' : 'primary'}`} data-tour={card.kind === 'todos' ? 'agent-add' : undefined} onClick={onOk}>
            {card.kind === 'todos' ? t('todo.bulkAdd', { count: card.items.length }) : t('agent.card.ok')}
          </button>
        </div>
      ) : (
        <p className="hint">{t(state === 'done' ? 'agent.card.done' : 'agent.card.cancelled')}</p>
      )}
    </section>
  );
}

// 칩 아이콘: 직접 그린 선 아이콘
const Icon = ({ d }: { d: string }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
);
const IconSearch = () => <Icon d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4" />;
const IconPlus = () => <Icon d="M12 5v14M5 12h14" />;
const IconNote = () => <Icon d="M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8 9h8M8 13h8M8 17h4" />;
const IconPlan = () => <Icon d="M12 3a9 9 0 1 0 9 9M12 7v5l3 2M17 3l4 4-4 4" />;

// iOS는 키보드가 열리면 보이는 영역(visualViewport)만 줄고 fixed 요소는 따라오지 않는다
function useViewport() {
  const [vp, setVp] = useState<{ top: number; height: number } | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      setVp({ top: vv.offsetTop, height: vv.height });
      document.body.classList.toggle('kb-open', window.innerHeight - vv.height > 120); // ponytail: 키보드 판정은 높이 차 120px 어림값
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      document.body.classList.remove('kb-open');
    };
  }, []);
  return vp;
}
