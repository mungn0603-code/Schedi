import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { colorOf } from './components/palette';
import { Sheet } from './components/ui';
import { AgentScreen } from './features/agent/AgentScreen';
import { EditorScreen } from './features/habit-editor/EditorScreen';
import { RecommendScreen } from './features/recommend/RecommendScreen';
import { DetailScreen } from './features/habit-detail/DetailScreen';
import { SettingsScreen } from './features/settings/SettingsScreen';
import { StatsScreen } from './features/stats/StatsScreen';
import { TimerScreen } from './features/timer/TimerScreen';
import { SortScreen } from './features/today/SortScreen';
import { TodayScreen } from './features/today/TodayScreen';
import { NavCtx, type Nav, type Route, type Tab } from './nav';
import { useStore } from './store';

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case 'edit': return <EditorScreen habitId={route.habitId} templateId={route.templateId} />;
    case 'detail': return <DetailScreen habitId={route.habitId} />;
    case 'sort': return <SortScreen />;
    case 'timer': return <TimerScreen habitId={route.habitId} />;
  }
}

const TABS: { tab: Tab; icon: string }[] = [
  { tab: 'agent', icon: '✎' },
  { tab: 'today', icon: '☰' },
  { tab: 'recommend', icon: '✦' },
  { tab: 'stats', icon: '▥' },
  { tab: 'settings', icon: '⚙︎' },
];

export default function App() {
  const { t } = useTranslation();
  const s = useStore();
  const [tab, setTab] = useState<Tab>('today');
  const [stack, setStack] = useState<Route[]>([]);
  const nav = useMemo<Nav>(
    () => ({
      go: (r) => setStack((st) => [...st, r]),
      back: () => setStack((st) => st.slice(0, -1)),
      setTab: (t) => {
        setStack([]);
        setTab(t);
      },
    }),
    [],
  );
  const onRoot = stack.length === 0;

  const { theme, accentColor } = s.settings;
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
      root.dataset.theme = dark ? 'dark' : 'light';
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#000000' : '#f2f2f7');
    };
    root.style.setProperty('--accent', colorOf(accentColor));
    apply();
    const mq = matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme, accentColor]);

  return (
    <NavCtx.Provider value={nav}>
      {/* 오늘 탭과 아래에 깔린 화면은 상태(선택 날짜, 스크롤)를 유지하도록 숨김만 */}
      <div className="screen" hidden={!(onRoot && tab === 'today')}>
        <TodayScreen />
      </div>
      {tab !== 'today' && (
        <div className="screen" hidden={!onRoot}>
          {tab === 'agent' ? <AgentScreen /> : tab === 'recommend' ? <RecommendScreen /> : tab === 'stats' ? <StatsScreen /> : <SettingsScreen />}
        </div>
      )}
      {stack.map((r, i) => (
        <div key={i} className="screen" hidden={i !== stack.length - 1}>
          <Screen route={r} />
        </div>
      ))}
      {onRoot && (
        <nav className="tabbar">
          {TABS.map((x) => (
            <button key={x.tab} className={tab === x.tab ? 'on' : ''} onClick={() => nav.setTab(x.tab)} aria-current={tab === x.tab ? 'page' : undefined}>
              <span className="tab-icon">{x.icon}</span>
              <span>{t(`tabs.${x.tab}`)}</span>
            </button>
          ))}
        </nav>
      )}
      {s.celebrate.length > 0 && (
        <Sheet onClose={s.dismissCelebrate}>
          <div className="celebrate">
            <div className="celebrate-icon">🎉</div>
            {s.celebrate.map((a) => {
              const h = s.byId.get(a.habitId)?.habit;
              return (
                <p key={a.id}>
                  {t('achievements.reached', { name: `${h?.icon ?? ''} ${h?.name ?? ''}`, n: a.milestone })}
                </p>
              );
            })}
            <button className="btn primary" onClick={s.dismissCelebrate}>{t('common.ok')}</button>
          </div>
        </Sheet>
      )}
    </NavCtx.Provider>
  );
}
