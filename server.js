import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import portalHandler from './api/portal.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const port = Number(process.env.PORT) || 3000;

app.set('trust proxy', true);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

app.use('/api/portal', express.json({ limit: '2mb' }));
app.all('/api/portal', portalHandler);

app.use(express.static(path.join(__dirname, 'public')));

app.listen(port, '0.0.0.0', () => {
  console.log(`Portal GEIOT listening on http://0.0.0.0:${port}`);
});
