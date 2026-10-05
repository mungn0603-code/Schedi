import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

// Google Identity Services (ADR-0065): 리다이렉트 없이 ID 토큰을 받는다. 설정의 계정 구역과 MCP 연결 동의 화면이 쓴다
// 공개값 (Google OAuth 웹 클라이언트 ID는 버튼이 페이지에 그대로 싣는 값이다). 환경 변수가 있으면 그쪽을 쓴다
export const GOOGLE_CLIENT_ID: string | undefined = import.meta.env.VITE_GOOGLE_CLIENT_ID || '285089963271-e7402useksvo9btlubrobmmnmeo6g9jc.apps.googleusercontent.com';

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
    let drawn = 0;
    let ro: ResizeObserver | undefined;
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
      // 앱 색에 맞춰 어두운 버튼, 행 너비에 맞춘다 (GIS 버튼 너비는 200~400px). 화면 폭이 바뀌면 다시 그린다
      const draw = () => {
        if (!el.current) return;
        const dark = document.documentElement.dataset.theme !== 'light';
        const width = Math.min(400, Math.max(200, Math.floor(el.current.clientWidth)));
        if (width === drawn) return;
        drawn = width;
        g.accounts.id.renderButton(el.current, {
          theme: dark ? 'filled_black' : 'outline', size: 'large', shape: 'pill', text: 'continue_with', width, locale: i18n.language,
        });
      };
      draw();
      ro = new ResizeObserver(draw);
      ro.observe(el.current);
    })().catch(() => cb.current.onError());
    return () => {
      alive = false;
      ro?.disconnect();
    };
  }, [i18n.language]);

  return <div ref={el} className="google-btn" />;
}
