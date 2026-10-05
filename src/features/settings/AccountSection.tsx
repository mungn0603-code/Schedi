import { useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { GOOGLE_CLIENT_ID, GoogleButton } from '../../components/GoogleButton';
import { syncUser } from '../../db/sync';
import { sb } from '../../services/supabase';
import { afterSignIn, signInWithGoogle, signOut, startSync, subscribeSync, syncNow, syncStatus } from '../../services/sync';

// 계정 (ADR-0065): 로그인하면 동기화가 켜진다. 로그인하지 않아도 지금처럼 기기에만 저장해 쓴다.
// 다른 설정 구역과 같은 행 모양. 계정 삭제는 맨 아래 위험 구역에 둔다
export function AccountSection() {
  const { t, i18n } = useTranslation();
  const st = useSyncExternalStore(subscribeSync, syncStatus);
  const [ask, setAsk] = useState<string | null>(null); // 기기·계정 둘 다 기록이 있을 때 사용자 id
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  // 로그인은 됐는데 동기화를 아직 고르지 않았으면(도중에 앱을 닫음, MCP 동의 화면에서 로그인) 다시 묻는다
  useEffect(() => {
    if (!st.email || syncUser()) return;
    sb.auth.getSession().then(({ data }) => {
      const s = data.session;
      if (s) afterSignIn(s).then((r) => r === 'ask' && setAsk(s.user.id), () => {});
    });
  }, [st.email]);

  const signIn = async (idToken: string, nonce: string) => {
    setBusy(true);
    setFailed(false);
    try {
      if ((await signInWithGoogle(idToken, nonce)) === 'ask') setAsk((await sb.auth.getUser()).data.user?.id ?? null);
    } catch {
      // 로그인 자체가 됐으면(세션 있음) 실패로 보이지 않는다. 동기화 오류는 상태 줄이 보여 준다
      if (!(await sb.auth.getSession()).data.session) setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const choose = async (choice: 'merge' | 'server') => {
    if (!ask) return;
    if (choice === 'server' && !confirm(t('account.serverConfirm'))) return;
    setBusy(true);
    await startSync(ask, choice).finally(() => setBusy(false));
    setAsk(null);
  };

  const doSignOut = async () => {
    if (!confirm(st.pending ? t('account.signOutPending', { n: st.pending }) : t('account.signOutConfirm'))) return;
    await signOut();
  };

  const time = (ms: number) => new Date(ms).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' });
  const line = st.syncing
    ? t('account.syncing')
    : st.error
      ? t('account.syncError')
      : st.pending
        ? t('account.pending', { n: st.pending })
        : st.lastAt
          ? t('account.synced', { time: time(st.lastAt) })
          : t('account.syncIdle');

  return (
    <>
      <h2>{t('account.title')}</h2>
      {ask ? (
        <>
          <p className="hint">{t('account.askBoth')}</p>
          <div className="btn-row">
            <button className="btn primary" disabled={busy} onClick={() => choose('merge')}>{t('account.merge')}</button>
            <button className="btn" disabled={busy} onClick={() => choose('server')}>{t('account.serverOnly')}</button>
          </div>
        </>
      ) : st.email ? (
        <>
          <div className="field row">
            <span className="account-email">{st.email}</span>
            <button className="text-btn" onClick={doSignOut}>{t('account.signOut')}</button>
          </div>
          <div className="field row">
            <span className={st.error ? 'warn' : 'muted'} aria-live="polite">{line}</span>
            <button className="text-btn" disabled={st.syncing} onClick={syncNow}>{t('account.syncNow')}</button>
          </div>
        </>
      ) : GOOGLE_CLIENT_ID ? (
        <div className="account-signin" aria-busy={busy}>
          <GoogleButton onCredential={signIn} onError={() => setFailed(true)} />
        </div>
      ) : (
        <p className="hint">{t('account.notConfigured')}</p>
      )}
      {failed && !st.email && <p className="warn">{t('account.signInFail')}</p>}
      <p className="hint">
        {t(st.email ? 'account.signedInHint' : 'account.hint')}{' '}
        <a href="/privacy.html" target="_blank" rel="noopener">{t('account.privacy')}</a>
      </p>
    </>
  );
}
