import { createContext, useContext } from 'react';

export type Tab = 'agent' | 'today' | 'recommend' | 'stats' | 'settings';

// 탭 위에 쌓이는 하위 화면
export type Route =
  | { name: 'edit'; habitId?: string; templateId?: string }
  | { name: 'detail'; habitId: string }
  | { name: 'sort' }
  | { name: 'timer'; habitId: string };

export interface Nav {
  go: (r: Route) => void;
  back: () => void;
  setTab: (t: Tab) => void;
}

export const NavCtx = createContext<Nav>({ go: () => {}, back: () => {}, setTab: () => {} });
export const useNav = () => useContext(NavCtx);
