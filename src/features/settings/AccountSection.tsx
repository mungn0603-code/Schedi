import { useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { GOOGLE_CLIENT_ID, GoogleButton } from '../../components/GoogleButton';
import { syncUser } from '../../db/sync';
import { sb } from '../../services/supabase';
import { afterSignIn, deleteAccount, signInWithGoogle, signOut, startSync, subscribeSync, syncNow, syncStatus } from '../../services/sync';

// 계정 (ADR-0065): 로그인하면 동기화가 켜진다. 로그인하지 않아도 지금처럼 기기에만 저장해 쓴다
export function AccountSection() {
  const { t, i18n } = useTranslation();
  const st = useSyncExternalStore(subscribeSync, syncStatus);
  const [ask, setAsk] = useState<string | null>(null); // 기기·계정 둘 다 기록이 있을 때 사용자 id
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(''); // 설정 화면 맨 아래 메시지는 여기서 안 보여서 따로 둔다

  // 로그인은 됐는데 동기화를 아직 고르지 않았으면(도중에 앱을 닫음, MCP 동의 화면에서 로그인) 다시 묻는다
  useEffect(() => {
    if (!st.email || syncUser()) return;
    sb.auth.getSession().then(({ data }) => {
      const s = data.session;
      if (s) afterSignIn(s).then((r) => r === 'ask' && setAsk(s.user.id), () => setMsg(t('account.syncError')));
    });
  }, [st.email, t]);

  const signIn = async (idToken: string, nonce: string) => {
    setBusy(true);
    setMsg('');
    try {
      if ((await signInWithGoogle(idToken, nonce)) === 'ask') setAsk((await sb.auth.getUser()).data.user?.id ?? null);
    } catch {
      setMsg(t('account.signInFail'));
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

  const doDelete = async () => {
    if (!confirm(t('account.deleteConfirm1')) || !confirm(t('account.deleteConfirm2'))) return;
    try {
      await deleteAccount();
      setMsg(t('account.deleted'));
    } catch {
      setMsg(t('account.deleteFail'));
    }
  };

  const line = st.syncing
    ? t('account.syncing')
    : st.error
      ? t('account.syncError')
      : st.pending
        ? t('account.pending', { n: st.pending })
        : st.lastAt
          ? t('account.synced', { time: new Date(st.lastAt).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' }) })
          : '';

  return (
    <>
      <h2>{t('account.title')}</h2>
      {msg && <p className="hint" aria-live="polite">{msg}</p>}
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
            <span>{st.email}</span>
            <button className="text-btn" onClick={doSignOut}>{t('account.signOut')}</button>
          </div>
          <div className="btn-row">
            <button className="btn" disabled={st.syncing} onClick={syncNow}>{t('account.syncNow')}</button>
          </div>
          {line && <p className="hint" aria-live="polite">{line}</p>}
          <button className="text-btn danger" onClick={doDelete}>{t('account.delete')}</button>
        </>
      ) : GOOGLE_CLIENT_ID ? (
        <div aria-busy={busy}>
          <GoogleButton onCredential={signIn} onError={() => setMsg(t('account.signInFail'))} />
          <p className="hint">{t('account.hint')}</p>
        </div>
      ) : (
        <p className="hint">{t('account.notConfigured')}</p>
      )}
      <a className="text-btn" href="/privacy.html" target="_blank" rel="noopener">{t('account.privacy')}</a>
    </>
  );
}
