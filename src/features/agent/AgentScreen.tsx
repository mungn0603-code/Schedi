import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { aiOf, chat, MAX_INPUT, type AgentError } from '../../services/gemini';
import { md } from '../../components/format';
import { runCard } from '../../db/runCard';
import { addCards, isFakeCall, resolveCall, responseOf, snapshot, textOf, type AgentData, type Card, type Part } from '../../domain/agent';
import { parseTodos } from '../../domain/todoParse';
import { useNav } from '../../nav';
import { useStore } from '../../store';

const MAX_ROUNDS = 4; // 지시 하나에 조회 → 작업 목록까지 부르는 최대 요청 수

// 에이전트 탭 (ADR-0064): 지시를 적으면 실행할 작업 목록을 만들고, 승인하면 한 번에 실행한다 (SPEC 5.11)
// 키가 없으면 기기 안 규칙으로 할 일만 정리한다 (ADR-0013)
export function AgentScreen({ draft = '' }: { draft?: string }) {
  const { t, i18n } = useTranslation();
  const s = useStore();
  const nav = useNav();
  const key = aiOf(s.settings);
  const today = s.ctx.today;
  const tour = !!draft;
  const [text, setText] = useState(draft); // 튜토리얼은 예시 문장을 채워 둔다 (ADR-0044)
  const [order, setOrder] = useState(''); // 작업 목록을 만든 지시
  const [cards, setCards] = useState<Card[]>([]);
  const [note, setNote] = useState(''); // 작업이 없을 때 짧은 답·오류
  const [ran, setRan] = useState(0);
  const [busy, setBusy] = useState(false);
  const vp = useViewport();

  const data: AgentData = { list: s.list, vacations: s.vacations, ctx: s.ctx, byId: s.byId };
  const show = (cs: Card[], n = '') => {
    setCards(cs);
    setNote(n || (cs.length ? '' : t('agent.none')));
  };

  const plan = async (said: string) => {
    if (!said.trim() || busy) return;
    said = said.slice(0, MAX_INPUT);
    setOrder(said);
    setText('');
    setRan(0);
    show([]);
    // 기기 안 규칙으로 할 일만 정리 (키가 없을 때, 튜토리얼에서 AI가 실패했을 때)
    const byRules = (n?: string) => {
      const items = parseTodos(said, today, today);
      show(items.length ? [{ kind: 'todos', items }] : [], n);
    };
    if (!key) return byRules();
    setBusy(true);
    let found: Card[] = []; // 요청을 넘겨 모은 작업. 도중에 실패해도 나온 것은 보여 준다
    try {
      const contents: { role: 'user' | 'model'; parts: Part[] }[] = [{ role: 'user', parts: [{ text: said }] }];
      let forceCall = false; // 함수 인자를 글로 써 버리면 한 번, 함수 호출을 강제해 다시 묻는다 (ADR-0073)
      let retried = false;
      for (let round = 0; round < MAX_ROUNDS; round++) {
        const parts = await chat(key, {
          contents,
          today,
          weekStartsOn: s.ctx.weekStartsOn,
          lang: i18n.language,
          nickname: s.settings.nickname,
          force: tour && round === 0 ? 'add_todos' : forceCall || undefined,
          context: snapshot(data),
        });
        const calls = parts
          .flatMap((p) => (p.functionCall ? [p.functionCall as Record<string, unknown>] : []))
          .map((fc) => resolveCall(fc, data, t('agent.summaryLabel')));
        const answer = textOf(parts);
        forceCall = !calls.length && !retried && isFakeCall(answer);
        if (forceCall) {
          retried = true;
          continue;
        }
        found = addCards(found, calls);
        // 조회·오류가 없으면 끝. 있으면 지금까지 나온 작업은 모아 두고 결과를 붙여 다시 묻는다 (ADR-0072)
        if (calls.every((c) => c.card)) return show(found, found.length || isFakeCall(answer) ? '' : answer);
        // 모델 응답 parts는 생각 서명째 그대로 다시 보낸다 (ADR-0062)
        contents.push({ role: 'model', parts }, { role: 'user', parts: calls.map(responseOf) });
      }
      show(found);
    } catch (e) {
      const n = t(`agent.fail.${e as AgentError}`);
      if (tour) byRules(n);
      else show(found, n);
    } finally {
      setBusy(false);
    }
  };

  const run = async () => {
    await s.run(async () => {
      for (const c of cards) await runCard(c, data, s.now, t('menu.copySuffix'));
    });
    setRan(cards.length);
    setCards([]);
    setOrder('');
  };

  const cancel = () => {
    setCards([]);
    setOrder('');
    setNote('');
  };

  const count = cards.reduce((n, c) => n + (c.kind === 'todos' || c.kind === 'complete' ? c.items.length : 1), 0);

  // 위 이름, 가운데 지시와 작업 목록, 입력창은 아래 (ADR-0040). 키보드가 올라와도 입력창이 키보드 바로 위에 붙는다 (ADR-0043)
  return (
    <div className="agent-screen" style={vp ?? undefined}>
      <header className="agent-top">
        <span />
        <span className="agent-name">{t('agent.name')}</span>
        <span />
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
        {!order && !busy && (
          <div className="agent-empty">
            <p>{ran ? t('agent.ran', { count: ran }) : t('agent.greet', { name: s.settings.nickname, context: s.settings.nickname ? 'name' : undefined })}</p>
            {!ran && <p className="hint">{t('agent.example')}</p>}
          </div>
        )}
        {order && <p className="agent-order">{order}</p>}
        {busy && <p className="hint">{t('agent.thinking')}</p>}
        {note && <p className="agent-note">{note}</p>}
        {cards.map((c, i) => (
          <CardView
            key={i}
            card={c}
            onEdit={(card) => setCards((cs) => cs.map((x, j) => (j === i ? card : x)))}
            onRemove={() => setCards((cs) => cs.filter((_, j) => j !== i))}
          />
        ))}
        {cards.length > 0 && (
          <div className="agent-card-actions">
            <button className="text-btn muted" onClick={cancel}>{t('agent.card.cancel')}</button>
            <button className={`btn ${cards.some((c) => c.kind === 'delete') ? 'danger' : 'primary'}`} data-tour="agent-add" onClick={run}>
              {t('agent.run', { count })}
            </button>
          </div>
        )}
      </main>
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          plan(text);
        }}
      >
        <textarea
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

// 작업 하나. ✕로 목록에서 뺀다. 할 일 추가는 항목별 ✕
function CardView({ card, onEdit, onRemove }: { card: Card; onEdit: (c: Card) => void; onRemove: () => void }) {
  const { t } = useTranslation();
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
            <button
              className="icon-btn"
              aria-label={t('menu.delete')}
              onClick={() => {
                const items = card.items.filter((_, j) => j !== i);
                if (items.length) onEdit({ ...card, items });
                else onRemove();
              }}
            >
              ✕
            </button>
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
      {card.kind === 'todos' ? body : (
        <div className="agent-card-row">
          <div>{body}</div>
          <button className="icon-btn" aria-label={t('menu.delete')} onClick={onRemove}>✕</button>
        </div>
      )}
    </section>
  );
}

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
