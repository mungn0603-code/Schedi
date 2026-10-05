import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

// Google Identity Services (ADR-0065): 리다이렉트 없이 ID 토큰을 받는다. 설정의 계정 구역과 MCP 연결 동의 화면이 쓴다
export const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;

type Gis = { accounts: { id: { initialize: (o: object) => void; renderButton: (el: HTMLElement, o: object) => void } } };

let loading: Promise<void> | undefined;
const loadGis = () =>
  (loading ??= new Promise<void>((ok, fail) => {
    const el = document.createElement('script');
    el.src = 'https://accounts.google.com/gsi/client';
    el.async = true;
    el.onload = () => ok();
    el.onerror = () => {
      loading = undefined;
      fail(new Error('gis'));
    };
    document.head.appendChild(el);
  }));

// Supabase는 원문 nonce를, Google은 SHA-256 해시(hex)를 받는다
async function makeNonce() {
  const raw = crypto.randomUUID();
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  return { raw, hashed: [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('') };
}

export function GoogleButton({ onCredential, onError }: { onCredential: (idToken: string, nonce: string) => void; onError: () => void }) {
  const { i18n } = useTranslation();
  const el = useRef<HTMLDivElement>(null);
  const cb = useRef({ onCredential, onError });
  useEffect(() => {
    cb.current = { onCredential, onError };
  });

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;
    let alive = true;
    (async () => {
      await loadGis();
      const nonce = await makeNonce();
      const g = (window as unknown as { google?: Gis }).google;
      if (!alive || !g || !el.current) return;
      g.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        nonce: nonce.hashed,
        use_fedcm_for_prompt: true,
        callback: ({ credential }: { credential: string }) => cb.current.onCredential(credential, nonce.raw),
      });
      g.accounts.id.renderButton(el.current, { theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with', locale: i18n.language });
    })().catch(() => cb.current.onError());
    return () => {
      alive = false;
    };
  }, [i18n.language]);

  return <div ref={el} className="google-btn" />;
}
