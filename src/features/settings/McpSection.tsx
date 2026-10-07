import { useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Fold } from '../../components/ui';
import { sb, SUPABASE_URL } from '../../services/supabase';
import { subscribeSync, syncStatus } from '../../services/sync';

const MCP_URL = `${SUPABASE_URL}/functions/v1/mcp`;
type Grant = { client: { id: string; name: string } };

// 설정 → AI → MCP 서버 (ADR-0067): 줄을 누르면 열린다. 연결 전에는 주소와 추가 방법, 연결 뒤에는 연결된 앱과 끊기
export function McpSection() {
  const { t } = useTranslation();
  const { email } = useSyncExternalStore(subscribeSync, syncStatus);
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState('');
  const [loaded, setLoaded] = useState<Grant[] | null>(null);
  const grants = email ? loaded : null;
  // Claude는 연결할 때마다 클라이언트를 새로 등록해 같은 이름의 허용이 여러 개 생긴다. 이름별 한 줄로 보인다
  const names = [...new Set(grants?.map((g) => g.client.name))];

  useEffect(() => {
    if (email) sb.auth.oauth.listGrants().then(({ data }) => setLoaded(data ?? []), () => setLoaded([]));
  }, [email]);

  const revoke = async (name: string) => {
    if (!confirm(t('mcp.revokeConfirm', { name }))) return;
    const mine = grants!.filter((g) => g.client.name === name);
    await Promise.all(mine.map((g) => sb.auth.oauth.revokeGrant({ clientId: g.client.id })));
    setLoaded((xs) => xs?.filter((x) => x.client.name !== name) ?? null);
  };

  return (
    <>
      <button className="field row mcp-row" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>{t('mcp.title')}</span>
        <span className="muted">
          {names.length ? `${names.join(', ')} ` : ''}
          <span className={open ? 'chev open' : 'chev'} aria-hidden>›</span>
        </span>
      </button>
      <Fold open={open}>
        <p className="hint">{t('mcp.hint')}</p>
        {!email ? (
          <p className="hint">{t('mcp.needSignIn')}</p>
        ) : names.length ? (
          names.map((name) => (
            <div key={name} className="field row">
              <span>{name}</span>
              <button className="text-btn danger" onClick={() => revoke(name)}>{t('mcp.revoke')}</button>
            </div>
          ))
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
          </>
        )}
      </Fold>
    </>
  );
}
