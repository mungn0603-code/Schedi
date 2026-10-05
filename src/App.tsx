import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { colorOf } from './components/palette';
import { RecapSheet } from './components/RecapSheet';
import { backupStale } from './db/backup';
import { useSignedIn } from './components/useSignedIn';
import { weekKey, weekRecap } from './domain/recap';
import { AgentScreen } from './features/agent/AgentScreen';
import { EditorScreen } from './features/editor/EditorScreen';
import { RecommendScreen } from './features/recommend/RecommendScreen';
import { DetailScreen } from './features/detail/DetailScreen';
import { SettingsScreen } from './features/settings/SettingsScreen';
import { StatsScreen } from './features/stats/StatsScreen';
import { TimerScreen } from './features/timer/TimerScreen';
import { TodayScreen } from './features/schedule/TodayScreen';
import { Tour } from './features/tutorial/Tour';
import { NavCtx, type Nav, type Route, type Tab } from './nav';
import { useStore } from './store';

// 돌아볼 기록(루틴 예정분이나 끝냈거나 놓친 일정)이 있는가 (ADR-0059)
function hasRecap(s: ReturnType<typeof useStore>) {
  const r = weekRecap(s.list, s.vacations, s.ctx);
  return r.habits.length > 0 || r.todos.done + r.todos.missed > 0;
}

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case 'edit': return <EditorScreen habitId={route.habitId} routine={route.routine} />;
    case 'detail': return <DetailScreen habitId={route.habitId} />;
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
  const signedIn = useSignedIn();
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

  // 회고 (ADR-0039, ADR-0059): 이번 주에 아직 안 봤고 돌아볼 기록이 있으면 한 번 띄운다. 닫으면 이번 주는 끝
  const week = weekKey(s.ctx);
  // 튜토리얼 (ADR-0044): 처음(기록 없음)이거나 다시 보기. 도중에는 리캡을 띄우지 않는다
  const tour = s.settings.tutorialDone === false || (s.settings.tutorialDone === undefined && !s.habits.length);
  // 루틴이 없어도 백업이 밀렸으면 띄워 백업을 권한다 (ADR-0056)
  const recapDue = !tour && s.settings.lastRecapWeek !== week && (hasRecap(s) || (s.habits.length > 0 && !signedIn && backupStale(s.settings.lastBackupAt, s.now)));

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
        <div className="screen" key={tab} hidden={!onRoot}>
          {tab === 'agent' ? <AgentScreen draft={tour ? t('tour.sample') : undefined} /> : tab === 'recommend' ? <RecommendScreen /> : tab === 'stats' ? <StatsScreen /> : <SettingsScreen />}
        </div>
      )}
      {stack.map((r, i) => (
        <div key={i} className="screen" hidden={i !== stack.length - 1}>
          <Screen route={r} />
        </div>
      ))}
      {recapDue && onRoot && <RecapSheet onClose={() => s.setSettings({ lastRecapWeek: week })} />}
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
      {tour && <Tour stats={<StatsScreen />} />}
    </NavCtx.Provider>
  );
}
