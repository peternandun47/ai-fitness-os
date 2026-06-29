// Monolith deploy: root build serves web/dist from ../../web/dist (see /railway.json watchPatterns).
import './load-env';
import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import routes from './routes';
import { whoopWebhookHandler } from './routes/whoop-webhook';
import { startWhoopPolling } from './services/whoop-poll';
import { startStravaPolling } from './services/strava-poll';
import { APP_NAME } from './config/brand';
import { isLlmConfigured, llmModel } from './services/llm-config';
import { sendSpaIndex } from './serve-spa';

const app = express();
app.set('trust proxy', 1);
const PORT = process.env.PORT || 3001;
const appUrl = process.env.APP_URL?.replace(/\/$/, '');

const webDist = path.resolve(__dirname, '../../web/dist');
const hasWebBuild = fs.existsSync(path.join(webDist, 'index.html'));

app.use(
  cors(
    process.env.NODE_ENV === 'production' && appUrl
      ? { origin: [appUrl, appUrl.replace(/^http:/, 'https:')], credentials: true }
      : undefined
  )
);

// WHOOP webhooks need raw body for HMAC signature verification (before JSON parser)
app.post(
  '/api/wearables/whoop/webhook',
  express.raw({ type: 'application/json' }),
  whoopWebhookHandler
);

app.use(express.json({ limit: '2mb' }));
app.use('/api', routes);

if (hasWebBuild) {
  app.use(
    express.static(webDist, {
      index: false,
      maxAge: '1y',
      immutable: true,
      setHeaders(res, filePath) {
        const base = path.basename(filePath);
        const noStore =
          filePath.endsWith('index.html') ||
          base === 'sw.js' ||
          base.startsWith('workbox-') ||
          base.endsWith('.webmanifest');
        if (noStore) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        } else if (base === 'og-image.jpg' || base === 'og-image.png') {
          res.setHeader('Cache-Control', 'public, max-age=3600');
        }
      },
    })
  );
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    sendSpaIndex(req, res, webDist, appUrl);
  });
  console.log('Serving web UI from /web/dist');
} else {
  app.get('/', (_req, res) => {
    res.json({
      name: `${APP_NAME} API`,
      status: 'running',
      web: 'Run `npm run dev` from project root for browser UI at http://localhost:5173',
      api: '/api',
    });
  });
}

app.listen(PORT, () => {
  const llmConfigured = isLlmConfigured();
  const model = llmModel();
  console.log(`${APP_NAME} API running on http://localhost:${PORT}`);
  console.log(
    llmConfigured
      ? `AI coach enabled (${model}) — food/workout parsing, chat, Today brief, weekly review`
      : 'AI coach disabled — set OPENAI_API_KEY in backend/.env to enable LLM features'
  );
  if (!hasWebBuild) {
    console.log(`Web UI (dev): http://localhost:5173`);
  } else {
    console.log(`Web UI: http://localhost:${PORT}`);
  }
  startWhoopPolling();
  startStravaPolling();
}).on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\nPort ${PORT} is already in use. Stop the other process first:`);
    console.error(`  netstat -ano | findstr :${PORT}`);
    console.error(`  taskkill /PID <pid> /F\n`);
    process.exit(1);
  }
  throw err;
});

export default app;
