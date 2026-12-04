import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const r = (p) => fileURLToPath(new URL(p, import.meta.url));

// On this machine the leaderboard API runs inside the dev server, with an in-memory
// store, so `npm run dev` works with no account or keys. Deployed, the same code runs
// as Vercel functions (api/run.js, api/scores.js).
function devApi() {
  return {
    name: 'dev-leaderboard-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url.startsWith('/api/')) return next();
        const { handle } = await server.ssrLoadModule('/api/_lib/leaderboard.js');
        let body = '';
        for await (const chunk of req) body += chunk;
        const out = await handle({ method: req.method, path: req.url, body, ip: req.socket.remoteAddress });
        res.statusCode = out.status;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(out.json));
      });
    },
  };
}

export default defineConfig({
  server: { port: 5173, strictPort: true },
  plugins: [devApi()],
  build: {
    target: 'es2022', // main.js awaits the surface photos at the top level
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      input: { main: r('./index.html'), play: r('./play/index.html') },
    },
  },
});
