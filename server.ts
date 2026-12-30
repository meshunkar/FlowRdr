import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { analyzeChunkRequest } from './api/chunk.ts';
import { defineWordRequest } from './api/define.ts';
import { loadGutendexCatalog } from './api/gutendex.ts';
import { loadGutenbergText } from './api/gutenberg.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // 1. Native Grammar & Prosody Chunking Engine (shared with Vercel /api/chunk.ts)
  app.post('/api/chunk', async (req: Request, res: Response) => {
    const result = await analyzeChunkRequest(req.body);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.status(result.status).json(result.body);
  });

  // 2. Personal Word Vault Auto-Definition (shared with Vercel /api/define.ts)
  app.post('/api/define', async (req: Request, res: Response) => {
    const result = await defineWordRequest(req.body);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.status(result.status).json(result.body);
  });

  // 3. Public-Domain Catalog Proxy (shared with Vercel /api/gutendex.ts)
  app.get('/api/gutendex', async (req: Request, res: Response) => {
    const result = await loadGutendexCatalog({
      search: typeof req.query.search === 'string' ? req.query.search : '',
      topic: typeof req.query.topic === 'string' ? req.query.topic : '',
      page: typeof req.query.page === 'string' ? req.query.page : '1',
    });
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (result.cacheControl) res.setHeader('Cache-Control', result.cacheControl);
    res.status(result.status).json(result.body);
  });

  // 4. Safe Public-Domain Plain-Text Proxy (shared with Vercel /api/gutenberg.ts)
  app.get('/api/gutenberg', async (req: Request, res: Response) => {
    const result = await loadGutenbergText({
      id: typeof req.query.id === 'string' ? req.query.id : '',
      ia: typeof req.query.ia === 'string' ? req.query.ia : '',
      url: typeof req.query.url === 'string' ? req.query.url : '',
    });
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (result.cacheControl) res.setHeader('Cache-Control', result.cacheControl);
    res.status(result.status).json(result.body);
  });

  // Health endpoint
  app.get('/api/health', (_req: Request, res: Response) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.json({ ok: true, hasGemini: Boolean(process.env.GEMINI_API_KEY) });
  });

  // Ensure unknown /api/* routes always return JSON 404 instead of falling through to SPA index.html
  app.all('/api/*', (req: Request, res: Response) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(404).json({ error: `API endpoint not found: ${req.method} ${req.path}` });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });

    // Vite 8's /@vite/client still calls transport.connect() in middlewareMode even
    // when hmr: false and ws: false. Disable the WS connect call while keeping all
    // client exports (updateStyle, removeStyle, createHotContext) intact.
    app.get('/@vite/client', async (_req: Request, res: Response, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const patched = result.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR WebSocket disabled in preview middleware mode */'
          )
          .replace(
            'else throw new SendBeforeConnectError("send was called before connect");',
            'else return;'
          )
          .replace(
            'else throw new SendBeforeConnectError("invoke was called before connect");',
            'else return;'
          );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FlowRdr server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start FlowRdr server:', err);
  process.exit(1);
});
