import { createContext, useContext } from 'react';

export type Route =
  | { name: 'today' }
  | { name: 'edit'; habitId?: string }
  | { name: 'detail'; habitId: string }
  | { name: 'stats' }
  | { name: 'settings' }
  | { name: 'sort' }
  | { name: 'timer'; habitId: string };

export interface Nav {
  go: (r: Route) => void;
  back: () => void;
}

export const NavCtx = createContext<Nav>({ go: () => {}, back: () => {} });
export const useNav = () => useContext(NavCtx);
