import { defineConfig } from 'vite';

// MCP Edge Function용 묶음 (ADR-0067): 앱의 도메인·DB 코드를 한 파일로. `npm run build:mcp`
// 큰 의존성은 Deno가 npm:으로 받는다 (배포 도구가 파일 내용을 그대로 보내야 해서 작게 유지). 버전은 package.json과 맞춘다
const NPM: Record<string, string> = {
  dexie: 'npm:dexie@4.4.6',
  'fake-indexeddb/auto': 'npm:fake-indexeddb@6.2.5/auto',
  'date-fns': 'npm:date-fns@4.4.0',
};

export default defineConfig({
  build: {
    lib: { entry: 'src/server/mcpCore.ts', formats: ['es'], fileName: () => 'core.js' },
    outDir: 'supabase/functions/mcp',
    emptyOutDir: false,
    minify: false,
    target: 'es2022',
    copyPublicDir: false,
    rollupOptions: { external: Object.keys(NPM), output: { paths: NPM } },
  },
});
