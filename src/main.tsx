import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './i18n';
import './index.css';
import App from './App';
import { addEvent } from './db/actions';
import { parseEvent } from './domain/events';
import { ConsentScreen } from './features/oauth/ConsentScreen';
import { initSync } from './services/sync';
import { StoreProvider } from './store';

// 단축어가 연 URL의 기록을 저장하고 주소창에서 지운다 (ADR-0025)
async function receiveEvent() {
  const q = new URLSearchParams(location.search);
  if (!q.has('event')) return;
  const e = parseEvent(q, Date.now());
  history.replaceState(null, '', location.pathname);
  if (e) await addEvent(e);
}

const root = createRoot(document.getElementById('root')!);
if (location.pathname === '/oauth/consent') {
  // MCP 연결 동의 화면 (ADR-0067): 앱 데이터 없이 로그인·승인만
  root.render(<StrictMode><ConsentScreen /></StrictMode>);
} else {
  initSync();
  receiveEvent().catch(() => {}).finally(() => root.render(
    <StrictMode>
      <StoreProvider>
        <App />
      </StoreProvider>
    </StrictMode>,
  ));
}
