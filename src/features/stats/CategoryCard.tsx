import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { classifyTodos, DEV_KEY, type AgentError } from '../../services/gemini';
import { setCategories } from '../../db/actions';
import { md } from '../../components/format';
import { Sheet } from '../../components/ui';
import { byCategory, cleanCategories, doneTodos, MAX_CLASSIFY } from '../../domain/categories';
import { lastLogDate } from '../../domain/status';
import { DoneList } from './DoneList';
import { useNav } from '../../nav';
import { useStore } from '../../store';

// 한 일을 AI가 카테고리로 정리 (ADR-0028). 한 번 분류한 일은 Habit.category에 남겨 다시 보내지 않는다
export function CategoryCard({ from }: { from: string }) {
  const { t } = useTranslation();
  const s = useStore();
  const nav = useNav();
  const key = s.settings.geminiApiKey || DEV_KEY;
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [openCat, setOpenCat] = useState<string | null>(null);

  const items = doneTodos(s.list, s.vacations, s.ctx, from);
  const groups = byCategory(items);
  const todo = items.filter((hd) => !hd.habit.category).slice(0, MAX_CLASSIFY);

  const classify = async () => {
    if (!key) return;
    setBusy(true);
    setMsg('');
    try {
      const known = [...new Set(s.habits.map((h) => h.category).filter((c): c is string => !!c))];
      const cats = cleanCategories(await classifyTodos(key, todo.map((hd) => hd.habit.name), known), todo.length);
      await s.run(() => setCategories(todo.flatMap((hd, i) => (cats[i] ? [{ id: hd.habit.id, category: cats[i]! }] : []))));
    } catch (e) {
      setMsg(t(`agent.error.${e as AgentError}`));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h2 className="card-label">{t('stats.category.title')}</h2>
      <section className="card">
        {!items.length && <p className="muted">{t('stats.category.empty')}</p>}
        <ul className="stat-list">
          {groups.map(([cat, xs]) => {
            const k = cat ?? '';
            return (
              <li key={k} className="cat-item" onClick={() => setOpenCat(k)}>
                <span>{cat ?? t('stats.category.none')}</span>
                <b>{t('stats.times', { n: xs.length })} ›</b>
              </li>
            );
          })}
        </ul>
        {todo.length > 0 &&
          (key ? (
            <button className="btn primary" disabled={busy} onClick={classify}>
              {busy ? t('agent.working') : t('stats.category.run', { n: todo.length })}
            </button>
          ) : (
            <p className="hint">
              {t('stats.category.needKey')}{' '}
              <button className="link-btn" onClick={() => nav.setTab('agent')}>{t('stats.category.goAgent')}</button>
            </p>
          ))}
        {msg && <p className="hint">{msg}</p>}
      </section>
      {openCat !== null && (
        <Sheet onClose={() => setOpenCat(null)}>
          <div className="sheet-title">{openCat || t('stats.category.none')}</div>
          <DoneList
            items={items.filter((hd) => (hd.habit.category ?? '') === openCat).map((hd) => ({ hd }))}
            sub={(hd) => { const d = lastLogDate(hd, s.ctx.dayStartsAt); return d ? md(d) : ''; }}
          />
        </Sheet>
      )}
    </>
  );
}
