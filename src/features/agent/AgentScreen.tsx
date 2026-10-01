import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { aiOf, MAX_INPUT, organizeTodos, type AgentError } from '../../services/gemini';
import { md } from '../../components/format';
import { addTodos } from '../../db/actions';
import { parseTodos, type ParsedTodo } from '../../domain/todoParse';
import { useNav } from '../../nav';
import { useStore } from '../../store';
import { Mascot } from '../../components/Mascot';

// 에이전트 탭: 자유롭게 쓴 글을 할 일로 정리해 한 번에 추가 (SPEC 5.11, ADR-0014)
export function AgentScreen({ draft = '' }: { draft?: string }) {
  const { t } = useTranslation();
  const s = useStore();
  const nav = useNav();
  const key = aiOf(s.settings);
  const today = s.ctx.today;
  const [text, setText] = useState(draft); // 튜토리얼은 예시 문장을 채워 둔다 (ADR-0044)
  const [items, setItems] = useState<ParsedTodo[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const vp = useViewport();

  const organize = async () => {
    setMsg('');
    if (!key) {
      setItems(parseTodos(text, today, today));
      return;
    }
    setBusy(true);
    try {
      setItems(await organizeTodos(key, text, today, today, s.ctx.weekStartsOn, t('agent.summaryLabel')));
    } catch (e) {
      // AI 실패 시 기기 안 규칙으로 대신 정리
      setItems(parseTodos(text, today, today));
      setMsg(t(`agent.error.${e as AgentError}`));
    } finally {
      setBusy(false);
    }
  };

  const add = async () => {
    if (!items?.length) return;
    const order = s.habits.length ? Math.max(...s.habits.map((h) => h.order)) + 1 : 0;
    await s.run(() => addTodos(items, order, s.now, today));
    setMsg(t('agent.added', { count: items.length }));
    setItems(null);
    setText('');
  };

  const reset = () => {
    setText('');
    setItems(null);
    setMsg('');
  };

  // 노션 AI처럼: 위 가운데 마스코트, 가운데 결과, 입력창은 아래 (ADR-0040).
  // 화면 전체를 보이는 영역에 맞춰 키보드가 올라와도 입력창이 키보드 바로 위에 붙는다 (ADR-0043)
  return (
    <div className="agent-screen" style={vp ?? undefined}>
      <header className="agent-top">
        <span />
        <div className="agent-id">
          <Mascot />
          <span className="agent-name">{t('agent.name')}</span>
        </div>
        <div className="topbar-side right">
          {(text || items) && <button className="text-btn" onClick={reset}>{t('agent.new')}</button>}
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
        {!items && !msg && !busy && (
          <div className="agent-empty">
            <p>{t('agent.greet', { name: s.settings.nickname, context: s.settings.nickname ? 'name' : undefined })}</p>
            <p className="hint">{t('agent.example')}</p>
          </div>
        )}
        {busy && <p className="hint agent-empty">{t('agent.working')}</p>}
        {msg && <p className="hint">{msg}</p>}
        {items && (
          items.length ? (
            <>
              <ul className="agent-list">
                {items.map((x, i) => (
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
                        : [x.start ? `${md(x.start)}~${md(x.date)}` : md(x.date), x.time].filter(Boolean).join(' ')}
                    </small>
                    <button
                      className="icon-btn"
                      aria-label={t('menu.delete')}
                      onClick={() => setItems(items.filter((_, j) => j !== i))}
                    >
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
              <button className="btn primary" data-tour="agent-add" onClick={add}>{t('todo.bulkAdd', { count: items.length })}</button>
            </>
          ) : (
            <p className="empty">{t('agent.none')}</p>
          )
        )}
      </main>
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim() && !busy) organize();
        }}
      >
        <textarea
          rows={2}
          maxLength={MAX_INPUT}
          placeholder={t('agent.placeholder')}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setItems(null);
          }}
        />
        <button className="send-btn" data-tour="agent-send" disabled={!text.trim() || busy} aria-label={t('agent.organize')}>↑</button>
      </form>
    </div>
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
