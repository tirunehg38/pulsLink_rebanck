import './config/supabaseAdmin.js';
import { fileURLToPath } from 'node:url';
import { hospitalRoutes } from './routes/hospitalRoutes.js';
import { donorRoutes } from './routes/donorRoutes.js';
import { dispatchRoutes } from './routes/dispatchRoutes.js';
import { startSmsWorker } from './services/smsService.js';

import express from 'express';
import cors from 'cors';
import http from 'node:http';
import { Server } from 'socket.io';

const app = express();
const server = http.createServer(app);
const origin = process.env.CLIENT_ORIGIN || 'http://localhost:5173';

app.use(cors({ origin }));
app.use(express.json({ limit: '16kb' }));
app.use(express.urlencoded({ extended: false, limit: '16kb' }));
app.use('/api', dispatchRoutes);
app.use('/api/hospitals', hospitalRoutes);
app.use('/api/donors', donorRoutes);
app.use((error, _req, res, _next) => {
  res.status(error.status === 400 || error.type === 'entity.too.large' ? 400 : 500).json({ error: 'Invalid request.' });
});

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

const io = new Server(server, { cors: { origin } });

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  startSmsWorker();
  const port = process.env.PORT || 3000;
  server.on('error', (error) => {
    console.error('Server failed to start:', error.message);
    process.exitCode = 1;
  });
  server.listen(port, () => {
    console.log(`Server listening on port ${server.address().port}`);
  });
}

export { app, server, io };
