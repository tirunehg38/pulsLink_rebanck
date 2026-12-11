import './config/supabaseAdmin.js';
import { fileURLToPath } from 'node:url';
import { hospitalRoutes } from './routes/hospitalRoutes.js';
import { donorRoutes } from './routes/donorRoutes.js';
import { dispatchRoutes } from './routes/dispatchRoutes.js';
import { profileRoutes } from './routes/profileRoutes.js';
import { adminRoutes } from './routes/adminRoutes.js';
import { aiRoutes } from './routes/aiRoutes.js';
import { transferRoutes } from './routes/transferRoutes.js';
import { startSmsWorker } from './services/smsService.js';
import { initSocket } from './services/socketService.js';

import express from 'express';
import cors from 'cors';
import http from 'node:http';
import { Server } from 'socket.io';

export function parseAllowedOrigins(rawOrigin = process.env.CLIENT_ORIGIN) {
  const entries = String(rawOrigin || 'http://localhost:5173')
    .split(',')
    .map((entry) => entry.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return entries.length ? entries : ['http://localhost:5173'];
}

const app = express();
app.set('trust proxy', 1);
const server = http.createServer(app);
const allowedOrigins = parseAllowedOrigins();

app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use('/api/profiles/me/avatar', express.json({ limit: '256kb' }));
app.use(express.json({ limit: '16kb' }));
app.use(express.urlencoded({ extended: false, limit: '16kb' }));

app.use('/api', dispatchRoutes);
app.use('/api/hospitals', hospitalRoutes);
app.use('/api/donors', donorRoutes);
app.use('/api/profiles', profileRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/transfers', transferRoutes);

app.use((error, _req, res, _next) => {
  res.status(error.status === 400 || error.type === 'entity.too.large' ? 400 : 500).json({ error: 'Invalid request.' });
});

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', uptime: Math.round(process.uptime()) });
});

const io = new Server(server, { cors: { origin: allowedOrigins, credentials: true } });
initSocket(io);

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const isWorkerDisabled = String(process.env.ENABLE_SMS_WORKER ?? '').trim().toLowerCase() === 'false';
  if (!isWorkerDisabled) {
    startSmsWorker();
  } else {
    console.log('[SMS Queue] Background worker disabled via ENABLE_SMS_WORKER=false.');
  }
  const port = process.env.PORT || 5000;
  server.on('error', (error) => {
    console.error('Server failed to start:', error.message);
    process.exit(1);
  });

  const shutdown = () => {
    server.close(() => {
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  server.listen(port, () => {
    console.log(`Server listening on port ${server.address().port}`);
  });
}

export { app, server, io };
