import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Mascot } from '../../components/Mascot';
import { RecapSheet } from '../../components/RecapSheet';
import { COLORS } from '../../components/palette';
import type { Settings } from '../../domain/types';
import { useNav, type Tab } from '../../nav';
import { DemoStore, useStore } from '../../store';
import sample from './sample.json';

// target = 밝혀 둘 곳(CSS 선택자). click = 그곳을 직접 눌러야 다음, next = [다음] 버튼.
// demo = 예시 기록으로 채운 통계를 전체 화면으로 덮는다. tab을 안 바꿔 진짜 통계(같은 선택자)가 밑에 없게
type Step = { id: string; tab?: Tab; target?: string; click?: true; next?: true; demo?: true; top?: true };

const STEPS: Step[] = [
  { id: 'welcome' },
  { id: 'agentPrompt', tab: 'agent', target: '.composer textarea', next: true },
  { id: 'agentSend', tab: 'agent', target: '[data-tour="agent-send"]', click: true },
  { id: 'agentResult', tab: 'agent', target: '.agent-list', next: true },
  { id: 'agentAdd', tab: 'agent', target: '[data-tour="agent-add"]', click: true },
  { id: 'todayList', tab: 'today', target: '[data-tour="today-list"]', next: true },
  { id: 'todayCheck', tab: 'today', target: '[data-tour="today-list"] .row-btn', click: true },
  { id: 'routineTab', tab: 'today', target: '[data-tour="routine-tab"]', click: true },
  { id: 'routineList', tab: 'today', target: '[data-tour="routine-list"]', next: true },
  { id: 'recommend', tab: 'recommend', target: '[data-tour="suggest-list"]', click: true, next: true },
  { id: 'statsRate', demo: true, target: '[data-tour="stats-rate"]', next: true },
  { id: 'statsCalendar', demo: true, target: '[data-tour="stats-calendar"]', next: true },
  { id: 'recap', demo: true, target: '[data-tour="recap-open"]', click: true },
  { id: 'recapSheet', demo: true, next: true, top: true },
  { id: 'groupAi', tab: 'settings', target: '[data-tour="group-ai"]', next: true },
  { id: 'vacation', tab: 'settings', target: '[data-tour="vacation-new"]', next: true },
  { id: 'done', tab: 'agent' },
];
const LAST = STEPS.length - 1;
// 예시 기록은 9/28~29뿐이라, 리캡은 다음 주 월요일(10/5) 기준으로 그 주를 보여준다
const RECAP_NOW = sample.exportedAt + 5 * 86_400_000;

type Box = { top: number; left: number; right: number; bottom: number };

// 첫 실행 튜토리얼 (ADR-0044): 게임처럼 한 곳만 밝히고 사용자가 직접 눌러 진행
export function Tour({ stats }: { stats: ReactNode }) {
  const { t } = useTranslation();
  const s = useStore();
  const nav = useNav();
  const [i, setI] = useState(0);
  const step = STEPS[i];
  const box = useTarget(step.target);
  const name = s.settings.nickname;
  const finish = () => s.setSettings({ tutorialDone: true });

  useEffect(() => {
    if (step.tab) nav.setTab(step.tab);
  }, [step, nav]);

  useEffect(() => {
    if (!step.click) return;
    const onClick = (e: MouseEvent) => {
      const el = document.querySelector(step.target!);
      if (!el?.contains(e.target as Node)) return;
      // 리캡은 통계 화면 대신 튜토리얼이 연다 (RECAP_NOW 기준)
      if (step.id === 'recap') e.stopPropagation();
      // 앱의 원래 동작(정리, 추가)이 먼저 돈 뒤 넘어간다
      setTimeout(() => setI(i + 1), 0);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [step, i]);

  if (i === 0 || i === LAST) {
    return (
      <>
        <div className="tour-dim" style={{ inset: 0 }} />
        <div className="tour-card" role="dialog">
          <Mascot size={64} />
          {i === 0 ? <Welcome onStart={() => setI(1)} onSkip={finish} /> : (
            <>
              <h2>{t('tour.doneTitle', { name, context: name ? 'name' : undefined })}</h2>
              {lines(t('tour.doneLines', { returnObjects: true }))}
              <button className="btn primary wide" onClick={finish}>{t('tour.go')}</button>
            </>
          )}
        </div>
      </>
    );
  }

  const dim = !step.demo || step.target;
  const k = `tour.steps.${step.id}`;
  const action = t(`${k}.action`, { defaultValue: '' });
  return (
    <>
      {step.demo && (
        <div className="tour-demo">
          <DemoStore backup={sample}>{stats}</DemoStore>
          {step.id === 'recapSheet' && (
            <DemoStore backup={sample} now={RECAP_NOW}>
              <RecapSheet onClose={() => setI(i + 1)} />
            </DemoStore>
          )}
        </div>
      )}
      {dim && (box ? <Hole b={box} /> : <div className="tour-dim" style={{ inset: 0 }} />)}
      <div className={`tour-bubble${step.top ? ' top' : ''}`} style={box ? nextTo(box) : undefined} role="dialog">
        <Mascot size={36} />
        <div>
          <b className="tour-title">{t(`${k}.title`)}</b>
          <p>{t(`${k}.body`, { sample: t('tour.sample') })}</p>
          {action && <p className="tour-do">{action}</p>}
          <div className="tour-actions">
            <button className="text-btn muted" onClick={finish}>{t('tour.skip')}</button>
            <span className="muted">{i}/{LAST - 1}</span>
            {step.next && <button className="btn primary" onClick={() => setI(i + 1)}>{t('common.next')}</button>}
          </div>
        </div>
      </div>
    </>
  );
}

// 부를 이름·언어·강조색 (사용자화)
function Welcome({ onStart, onSkip }: { onStart: () => void; onSkip: () => void }) {
  const { t } = useTranslation();
  const s = useStore();
  const st = s.settings;
  const [name, setName] = useState(st.nickname ?? '');
  return (
    <>
      <h2>{t('tour.welcomeTitle')}</h2>
      {lines(t('tour.welcomeLines', { returnObjects: true }))}
      <label className="tour-field">
        <span>{t('tour.nameAsk')}</span>
        <input value={name} maxLength={20} placeholder={t('tour.namePlaceholder')} onChange={(e) => setName(e.target.value)} />
      </label>
      <div className="segmented">
        {(['ko', 'en'] as const).map((l) => (
          <button key={l} className={st.language === l ? 'on' : ''} onClick={() => s.setSettings({ language: l as Settings['language'] })}>
            {l === 'ko' ? '한국어' : 'English'}
          </button>
        ))}
      </div>
      <div className="swatches">
        {Object.entries(COLORS).map(([k, c]) => (
          <button key={k} className={st.accentColor === k ? 'on' : ''} style={{ background: c }} onClick={() => s.setSettings({ accentColor: k })} aria-label={k} />
        ))}
      </div>
      {/* 시작하면 false로 둬, 튜토리얼 중 할 일이 생겨도 계속 보인다 */}
      <button className="btn primary wide" onClick={() => s.setSettings({ nickname: name.trim() || undefined, tutorialDone: false }).then(onStart)}>
        {t('tour.start')}
      </button>
      <button className="text-btn muted" onClick={onSkip}>{t('tour.skip')}</button>
    </>
  );
}

// 짧은 문장 여러 줄은 줄마다 문단으로
const lines = (xs: unknown) => (xs as string[]).map((x) => <p key={x}>{x}</p>);

// 말풍선은 밝힌 곳 바로 아래나 위. 둘 다 좁으면(큰 목록) 화면 아래에 겹쳐 둔다
function nextTo(b: Box) {
  const room = 170;
  if (innerHeight - b.bottom >= room) return { top: b.bottom + 12, bottom: 'auto' };
  if (b.top >= room) return { bottom: innerHeight - b.top + 12, top: 'auto' };
  return undefined;
}

// 밝힌 곳만 뚫린 어두운 막. 네 조각이라 뚫린 곳은 그대로 눌린다
function Hole({ b }: { b: Box }) {
  const h = b.bottom - b.top;
  return (
    <>
      <div className="tour-dim" style={{ top: 0, left: 0, right: 0, height: b.top }} />
      <div className="tour-dim" style={{ top: b.bottom, left: 0, right: 0, bottom: 0 }} />
      <div className="tour-dim" style={{ top: b.top, height: h, left: 0, width: b.left }} />
      <div className="tour-dim" style={{ top: b.top, height: h, left: b.right, right: 0 }} />
      <div className="tour-hole" style={{ top: b.top, left: b.left, width: b.right - b.left, height: h }} />
    </>
  );
}

// ponytail: 대상 위치를 120ms마다 다시 잰다. 화면이 늦게 뜨거나(AI 응답) 스크롤돼도 따라가게. 끊기면 ResizeObserver로
function useTarget(sel: string | undefined) {
  const [box, setBox] = useState<Box | null>(null);
  useEffect(() => {
    setBox(null);
    if (!sel) return;
    let shown = false;
    const id = setInterval(() => {
      const el = document.querySelector(sel);
      if (!el) return setBox(null);
      if (!shown) el.scrollIntoView({ block: 'center' });
      shown = true;
      const r = el.getBoundingClientRect();
      const pad = 6;
      const next = {
        top: Math.max(0, r.top - pad),
        left: Math.max(0, r.left - pad),
        right: Math.min(innerWidth, r.right + pad),
        bottom: Math.min(innerHeight, r.bottom + pad),
      };
      setBox((b) => (b && JSON.stringify(b) === JSON.stringify(next) ? b : next));
    }, 120);
    return () => clearInterval(id);
  }, [sel]);
  return box;
}
