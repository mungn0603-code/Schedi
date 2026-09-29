import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { aiOf, MAX_INPUT, organizeTodos, type AgentError } from '../../services/gemini';
import { md } from '../../components/format';
import { Header } from '../../components/ui';
import { addTodos } from '../../db/actions';
import { parseTodos, type ParsedTodo } from '../../domain/todoParse';
import { useNav } from '../../nav';
import { useStore } from '../../store';

// 에이전트 탭: 자유롭게 쓴 글을 할 일로 정리해 한 번에 추가 (SPEC 5.11, ADR-0014)
export function AgentScreen() {
  const { t } = useTranslation();
  const s = useStore();
  const nav = useNav();
  const key = aiOf(s.settings);
  const today = s.ctx.today;
  const [text, setText] = useState('');
  const [items, setItems] = useState<ParsedTodo[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const organize = async () => {
    setMsg('');
    if (!key) {
      setItems(parseTodos(text, today, today));
      return;
    }
    setBusy(true);
    try {
      setItems(await organizeTodos(key, text, today, today, s.ctx.weekStartsOn));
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

  return (
    <>
      <Header title={t('agent.title')} />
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
        <textarea
          rows={6}
          maxLength={MAX_INPUT}
          placeholder={t('agent.placeholder')}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setItems(null);
          }}
        />
        <button className="btn primary" disabled={!text.trim() || busy} onClick={organize}>
          {busy ? t('agent.working') : t('agent.organize')}
        </button>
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
                        : x.start ? `${md(x.start)}~${md(x.date)}` : md(x.date)}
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
              <button className="btn primary" onClick={add}>{t('todo.bulkAdd', { count: items.length })}</button>
            </>
          ) : (
            <p className="empty">{t('agent.none')}</p>
          )
        )}
      </main>
    </>
  );
}
