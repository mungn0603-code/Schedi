import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './i18n';
import './index.css';
import App from './App';
import { addEvent } from './db/actions';
import { parseEvent } from './domain/events';
import { StoreProvider } from './store';

// 단축어가 연 URL의 기록을 저장하고 주소창에서 지운다 (ADR-0025)
async function receiveEvent() {
  const q = new URLSearchParams(location.search);
  if (!q.has('event')) return;
  const e = parseEvent(q, Date.now());
  history.replaceState(null, '', location.pathname);
  if (e) await addEvent(e);
}

receiveEvent().catch(() => {}).finally(() => createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoreProvider>
      <App />
    </StoreProvider>
  </StrictMode>,
));
