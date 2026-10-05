import { createClient } from '@supabase/supabase-js';

// 공개값 (ADR-0012 프로젝트). 데이터 접근은 RLS가 막는다
export const SUPABASE_URL = 'https://srxaxmpiwbivtaoybkib.supabase.co';
const PUBLISHABLE_KEY = 'sb_publishable_--f8A3nTr845cgRtm0Xx9A_78G9nTTm';

export const sb = createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});
