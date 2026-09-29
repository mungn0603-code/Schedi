import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { addDays, periodOf } from '../../domain/date';
import { appMinutes, sleepAverage } from '../../domain/events';
import { useStore } from '../../store';

const APP = /^[a-z0-9._-]{1,40}$/; // parseEvent와 같은 규칙 (ADR-0025)

// SNS·수면 (ADR-0025) + 단축어 설정 안내 (ADR-0029). 에이전트 키 입력 카드처럼 기록이 없으면 안내를 펼친다
export function LifeCard() {
  const { t } = useTranslation();
  const s = useStore();
  const [open, setOpen] = useState(false);
  const [app, setApp] = useState('instagram');
  const [copied, setCopied] = useState('');

  const start = periodOf(s.ctx.today, 'week', s.ctx.weekStartsOn).start;
  const end = addDays(start, 6);
  const apps = appMinutes(s.events, s.ctx.dayStartsAt, start, end);
  const snsTotal = apps.reduce((a, [, m]) => a + m, 0);
  const sleep = sleepAverage(s.events, s.ctx.dayStartsAt, start, end);
  const hm = (m: number) => t('stats.life.hm', { h: Math.floor(m / 60), m: m % 60 });
  const last = s.events.at(-1);

  const name = app.trim().toLowerCase();
  const base = `${location.origin}/?event=`;
  const urls: [string, string][] = [
    ['open', `${base}app_open&app=${name}`],
    ['close', `${base}app_close&app=${name}`],
    ['sleep', `${base}sleep&value=`],
  ];
  // iOS는 누른 직후(사용자 동작 안)에만 복사를 허용해서 await 없이 부른다
  // 복사하고 바로 단축어 앱을 연다. 자동화 자체는 iOS가 링크로 설치하는 것을 막아 직접 만들어야 한다 (ADR-0029)
  const copy = (key: string, text: string) => {
    navigator.clipboard?.writeText(text).then(() => setCopied(key), () => setCopied(''));
    location.href = 'shortcuts://';
  };

  return (
    <>
      <h2 className="card-label">{t('stats.life.title')}</h2>
      <section className="card">
        {s.events.length > 0 && (
          <>
            <div className="stat-grid">
              <div className="stat"><b>{apps.length ? hm(snsTotal) : '–'}</b><span>{t('stats.life.sns')}</span></div>
              <div className="stat"><b>{sleep === null ? '–' : hm(sleep)}</b><span>{t('stats.life.sleep')}</span></div>
            </div>
            {apps.length > 0 && (
              <ul className="stat-list">
                {apps.map(([a, m]) => <li key={a}><span>{a}</span><b>{hm(m)}</b></li>)}
              </ul>
            )}
            <p className="hint">{t('stats.life.last', { n: s.events.length, at: new Date(last!.ts).toLocaleString() })}</p>
          </>
        )}
        {s.events.length > 0 && !open ? (
          <button className="link-btn" onClick={() => setOpen(true)}>{t('stats.life.setupAgain')}</button>
        ) : (
          <div className="life-setup">
            <h3>{t('stats.life.setup')}</h3>
            <label className="field row">
              <span>{t('stats.life.appName')}</span>
              <input value={app} onChange={(e) => setApp(e.target.value)} autoCapitalize="none" autoCorrect="off" />
            </label>
            {!APP.test(name) && <p className="warn">{t('stats.life.appInvalid')}</p>}
            <ol className="hint">
              <li>{t('stats.life.step1')}</li>
              <li>{t('stats.life.step2')}</li>
              <li>{t('stats.life.step3')}</li>
            </ol>
            {urls.slice(0, 2).map(([k, u]) => (
              <div key={k} className="copy-row">
                <code>{u}</code>
                <button className="btn" disabled={!APP.test(name)} onClick={() => copy(k, u)}>
                  {copied === k ? t('launch.copied') : t(`stats.life.copy.${k}`)}
                </button>
              </div>
            ))}
            <h3>{t('stats.life.sleepTitle')}</h3>
            <ol className="hint">
              <li>{t('stats.life.sleep1')}</li>
              <li>{t('stats.life.sleep2')}</li>
            </ol>
            <div className="copy-row">
              <code>{urls[2][1]}</code>
              <button className="btn" onClick={() => copy('sleep', urls[2][1])}>
                {copied === 'sleep' ? t('launch.copied') : t('stats.life.copy.sleep')}
              </button>
            </div>
            <p className="hint">{t('stats.life.why')}</p>
            <p className="hint">{t('stats.life.check')}</p>
          </div>
        )}
      </section>
    </>
  );
}
