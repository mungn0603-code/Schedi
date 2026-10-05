// 원격 MCP 서버 (ADR-0067). Streamable HTTP, 요청마다 새 서버(상태 없음)
// 인증: Supabase Auth OAuth 2.1 서버가 준 사용자 토큰. 없으면 401 + 보호 자원 메타데이터 주소(RFC 9728)
// 핵심 로직은 core.js(`npm run build:mcp`로 src/server/mcpCore.ts를 묶은 것). 이 파일만 손으로 쓴다
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { Server } from 'npm:@modelcontextprotocol/sdk@1.25.3/server/index.js';
import { WebStandardStreamableHTTPServerTransport } from 'npm:@modelcontextprotocol/sdk@1.25.3/server/webStandardStreamableHttp.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from 'npm:@modelcontextprotocol/sdk@1.25.3/types.js';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { callTool, INSTRUCTIONS, selfTest, TOOL_DEFS } from './core.js';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const RESOURCE = `${URL_}/functions/v1/mcp`;
const META = `${RESOURCE}/.well-known/oauth-protected-resource`;
const PAGE = 1000;

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
const unauthorized = (error?: string) =>
  json({ error: error ?? 'unauthorized' }, 401, {
    'WWW-Authenticate': `Bearer resource_metadata="${META}"${error ? `, error="${error}"` : ''}`,
  });

Deno.serve(async (req) => {
  const path = new URL(req.url).pathname;
  if (path.endsWith('/.well-known/oauth-protected-resource')) {
    return json({ resource: RESOURCE, authorization_servers: [`${URL_}/auth/v1`], bearer_methods_supported: ['header'], scopes_supported: ['openid', 'email', 'profile'] });
  }
  // 상태 확인. 날짜는 사용자 시간대로 옮겨 계산하므로(core.js shiftMs) 런타임 시간대는 참고용
  // ?selftest: 고정 입력의 결과(로컬 `selfTest()`와 비교해 배포본이 온전한지 본다)
  if (req.method === 'GET' && path.endsWith('/health')) {
    const selftest = new URL(req.url).searchParams.has('selftest') ? await selfTest() : undefined;
    return json({ ok: true, runtimeOffsetMin: new Date().getTimezoneOffset(), selftest });
  }

  const token = req.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return unauthorized();
  const sb = createClient(URL_, ANON, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
  const { data: u, error: authError } = await sb.auth.getUser(token);
  if (authError || !u.user) return unauthorized('invalid_token');
  const userId = u.user.id;

  const server = new Server({ name: 'schedi', version: '1.0.0' }, { capabilities: { tools: {} }, instructions: INSTRUCTIONS });
  server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: TOOL_DEFS }));
  server.setRequestHandler(CallToolRequestSchema, async (r) => {
    const text = (x: unknown, isError = false) => ({ content: [{ type: 'text' as const, text: JSON.stringify(x) }], isError });
    try {
      // 그 사용자의 살아 있는 레코드 전체 (RLS로 본인 것만)
      const rows = [];
      for (let last = 0; ; ) {
        const { data, error } = await sb.from('records').select('tbl,id,data,field_ts,deleted_ts,seq').is('deleted_ts', null).gt('seq', last).order('seq').limit(PAGE);
        if (error) throw error;
        rows.push(...data);
        if (data.length < PAGE) break;
        last = data[data.length - 1].seq;
      }
      const run = await callTool(userId, rows, r.params.name, (r.params.arguments ?? {}) as Record<string, unknown>, Date.now());
      if (run.changes.length) {
        const { error } = await sb.rpc('push_changes', { changes: run.changes });
        if (error) throw error;
      }
      const result = run.result as Record<string, unknown>;
      return text(result, 'error' in result);
    } catch (e) {
      return text({ error: e instanceof Error ? e.message : String(e) }, true);
    }
  });

  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(req);
});
