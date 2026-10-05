import { useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { sb, SUPABASE_URL } from '../../services/supabase';
import { subscribeSync, syncStatus } from '../../services/sync';

const MCP_URL = `${SUPABASE_URL}/functions/v1/mcp`;
type Grant = { client: { id: string; name: string } };

// 설정 → AI → MCP 서버 (ADR-0067): 주소, Claude에 추가하는 방법, 연결된 앱과 끊기
export function McpSection() {
  const { t } = useTranslation();
  const { email } = useSyncExternalStore(subscribeSync, syncStatus);
  const [msg, setMsg] = useState('');
  const [loaded, setLoaded] = useState<Grant[] | null>(null);
  const grants = email ? loaded : null;

  useEffect(() => {
    if (email) sb.auth.oauth.listGrants().then(({ data }) => setLoaded(data ?? []), () => setLoaded([]));
  }, [email]);

  const revoke = async (g: Grant) => {
    if (!confirm(t('mcp.revokeConfirm', { name: g.client.name }))) return;
    await sb.auth.oauth.revokeGrant({ clientId: g.client.id });
    setLoaded((xs) => xs?.filter((x) => x.client.id !== g.client.id) ?? null);
  };

  return (
    <>
      <h2>{t('mcp.title')}</h2>
      <p className="hint">{t('mcp.hint')}</p>
      {!email ? (
        <p className="hint">{t('mcp.needSignIn')}</p>
      ) : (
        <>
          {/* 주소는 공백 없이 길어 행 안에 두면 넘친다. 상자에서 줄바꿈하고 복사 버튼은 아래에 */}
          <p className="hint">{t('mcp.url')}</p>
          <code className="mcp-url">{MCP_URL}</code>
          <div className="btn-row">
            <button className="btn" onClick={() => navigator.clipboard?.writeText(MCP_URL).then(() => setMsg(t('mcp.copied')), () => {})}>
              {t('mcp.copy')}
            </button>
          </div>
          {msg && <p className="hint" aria-live="polite">{msg}</p>}
          <p className="hint">{t('mcp.howTo')}</p>
          {grants && (
            <>
              <p className="hint">{t('mcp.connected')}</p>
              {grants.length === 0 && <p className="hint">{t('mcp.none')}</p>}
              {grants.map((g) => (
                <div key={g.client.id} className="field row">
                  <span>{g.client.name}</span>
                  <button className="text-btn danger" onClick={() => revoke(g)}>{t('mcp.revoke')}</button>
                </div>
              ))}
            </>
          )}
        </>
      )}
    </>
  );
}
