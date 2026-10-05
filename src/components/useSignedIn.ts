import { useSyncExternalStore } from 'react';
import { subscribeSync, syncStatus } from '../services/sync';

// 로그인했는가. 계정 구역·데이터 구역·회고가 같은 기준(세션의 이메일)을 쓴다 (ADR-0069)
export const useSignedIn = () => useSyncExternalStore(subscribeSync, () => !!syncStatus().email);
