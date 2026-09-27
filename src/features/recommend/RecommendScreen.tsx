import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { colorOf } from '../../components/palette';
import { Header } from '../../components/ui';
import { habitInsights } from '../../domain/insights';
import { CATALOG, recommend } from '../../domain/recommend';
import type { Category, Difficulty, RecommendPrefs, TimeOfDay } from '../../domain/types';
import { useNav } from '../../nav';
import { useStore } from '../../store';

const CATEGORIES: Category[] = ['health', 'exercise', 'study', 'mind', 'sleep', 'tidy', 'restraint'];
const TIMES: TimeOfDay[] = ['morning', 'day', 'evening'];
const DIFFICULTIES: (Difficulty | 'any')[] = ['any', 'easy', 'medium', 'hard'];

// 기기 안 규칙 기반 추천 (SPEC 5.10, ADR-0010)
export function RecommendScreen() {
  const { t } = useTranslation();
  const s = useStore();
  const nav = useNav();
  const prefs = s.settings.recommendPrefs;
  const setPrefs = (p: Partial<RecommendPrefs>) => s.setSettings({ recommendPrefs: { ...prefs, ...p } });
  const toggle = <T,>(xs: T[], x: T) => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);

  // 할 일은 1회성이라 습관 통계에서 뺀다
  const active = s.list.filter((hd) => !hd.habit.archived && hd.habit.type !== 'todo');
  const used = new Set<string>();
  for (const { habit } of active) {
    if (habit.templateId) used.add(habit.templateId);
    const same = CATALOG.find((x) => t(`templates.${x.id}`) === habit.name);
    if (same) used.add(same.id);
  }
  const ins = habitInsights(active, s.vacations, s.ctx);
  const sum = (xs: typeof ins) => {
    const c = xs.reduce((a, x) => a + x.completed, 0);
    const m = xs.reduce((a, x) => a + x.missed, 0);
    return c + m ? c / (c + m) : null;
  };
  const categoryRates: Partial<Record<Category, number>> = {};
  for (const c of CATEGORIES) {
    const r = sum(ins.filter((x) => CATALOG.find((y) => y.id === x.hd.habit.templateId)?.category === c));
    if (r !== null) categoryRates[c] = r;
  }
  const list = recommend({ prefs, usedTemplateIds: used, overallRate: sum(ins), categoryRates });

  return (
    <>
      <Header title={t('recommend.title')} />
      <main className="content">
        <section className="card">
          <h2>{t('recommend.prefs')}</h2>
          <h3>{t('recommend.categories')}</h3>
          <div className="day-chips">
            {CATEGORIES.map((c) => (
              <button key={c} className={prefs.categories.includes(c) ? 'chip on' : 'chip'} onClick={() => setPrefs({ categories: toggle(prefs.categories, c) })}>
                {t(`category.${c}`)}
              </button>
            ))}
          </div>
          <h3>{t('recommend.times')}</h3>
          <div className="day-chips">
            {TIMES.map((x) => (
              <button key={x} className={prefs.times.includes(x) ? 'chip on' : 'chip'} onClick={() => setPrefs({ times: toggle(prefs.times, x) })}>
                {t(`timeOfDay.${x}`)}
              </button>
            ))}
          </div>
          <h3>{t('recommend.difficulty')}</h3>
          <div className="segmented">
            {DIFFICULTIES.map((d) => (
              <button key={d} className={prefs.difficulty === d ? 'on' : ''} onClick={() => setPrefs({ difficulty: d })}>
                {t(`difficulty.${d}`)}
              </button>
            ))}
          </div>
        </section>

        {!list.length && <p className="empty">{t('recommend.allAdded')}</p>}
        <ul className="suggest-list">
          {list.map(({ template: x, reasons }) => (
            <li key={x.id} style={{ '--c': colorOf(x.color) } as CSSProperties}>
              <span className="suggest-icon">{x.icon}</span>
              <div className="suggest-text">
                <b>{t(`templates.${x.id}`)}</b>
                <small>
                  {t(`category.${x.category}`)} · {x.time === 'any' ? t('timeOfDay.any') : t(`timeOfDay.${x.time}`)} · {t(`difficulty.${x.difficulty}`)}
                  {x.type === 'bad' && ` · ${t('type.bad')}`}
                </small>
                {reasons.length > 0 && <small className="reason">{reasons.map((r) => t(`recommend.reason.${r}`)).join(' · ')}</small>}
              </div>
              <button className="btn primary" onClick={() => nav.go({ name: 'edit', templateId: x.id })}>{t('recommend.add')}</button>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
