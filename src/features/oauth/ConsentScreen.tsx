import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { OAuthAuthorizationDetails } from '@supabase/supabase-js';
import { GOOGLE_CLIENT_ID, GoogleButton } from '../../components/GoogleButton';
import { sb } from '../../services/supabase';

// MCP 연결 동의 화면 (ADR-0067). Supabase Auth OAuth 서버가 /oauth/consent?authorization_id= 로 보낸다.
// Claude 앱이 연 브라우저에서 열리므로 앱 데이터·동기화 없이 로그인과 승인만 한다
export function ConsentScreen() {
  const { t } = useTranslation();
  const id = new URLSearchParams(location.search).get('authorization_id');
  const [state, setState] = useState<'loading' | 'signin' | 'ask' | 'done' | 'error'>('loading');
  const [details, setDetails] = useState<OAuthAuthorizationDetails | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }, []);

  const load = useCallback(async () => {
    if (!id) return setState('error');
    const { data: s } = await sb.auth.getSession();
    if (!s.session) return setState('signin');
    const { data, error } = await sb.auth.oauth.getAuthorizationDetails(id);
    if (error || !data) return setState('error');
    if ('redirect_url' in data && !('authorization_id' in data)) {
      setState('done');
      location.href = data.redirect_url; // 이미 승인한 클라이언트
      return;
    }
    setDetails(data as OAuthAuthorizationDetails);
    setState('ask');
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const signIn = async (token: string, nonce: string) => {
    const { error } = await sb.auth.signInWithIdToken({ provider: 'google', token, nonce });
    if (error) return setState('error');
    load();
  };

  const decide = async (ok: boolean) => {
    if (!id) return;
    setState('loading');
    const { data, error } = ok ? await sb.auth.oauth.approveAuthorization(id) : await sb.auth.oauth.denyAuthorization(id);
    if (error || !data) return setState('error');
    setState('done');
    location.href = data.redirect_url;
  };

  return (
    <main className="content form consent">
      <h1>{t('consent.title')}</h1>
      {state === 'loading' && <p className="hint">{t('consent.loading')}</p>}
      {state === 'error' && <p className="hint">{t('consent.error')}</p>}
      {state === 'done' && <p className="hint">{t('consent.done')}</p>}
      {state === 'signin' &&
        (GOOGLE_CLIENT_ID ? (
          <>
            <p>{t('consent.signIn')}</p>
            <GoogleButton onCredential={signIn} onError={() => setState('error')} />
          </>
        ) : (
          <p className="hint">{t('account.notConfigured')}</p>
        ))}
      {state === 'ask' && details && (
        <>
          <p>{t('consent.ask', { client: details.client.name || t('consent.unknownClient') })}</p>
          <ul className="consent-list">
            <li>{t('consent.read')}</li>
            <li>{t('consent.write')}</li>
          </ul>
          <p className="hint">{t('consent.account', { email: details.user.email })}</p>
          <p className="hint">{t('consent.revoke')}</p>
          <div className="btn-row">
            <button className="btn" onClick={() => decide(false)}>{t('consent.deny')}</button>
            <button className="btn primary" onClick={() => decide(true)}>{t('consent.approve')}</button>
          </div>
        </>
      )}
    </main>
  );
}
