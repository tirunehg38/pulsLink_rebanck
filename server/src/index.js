require('./config/supabaseAdmin');

const express = require('express');
const cors = require('cors');
const http = require('node:http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const origin = process.env.CLIENT_ORIGIN || 'http://localhost:5173';

app.use(cors({ origin }));
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

const io = new Server(server, { cors: { origin } });

if (require.main === module) {
  const port = process.env.PORT || 3000;
  server.on('error', (error) => {
    console.error('Server failed to start:', error.message);
    process.exitCode = 1;
  });
  server.listen(port, () => {
    console.log(`Server listening on port ${server.address().port}`);
  });
}

module.exports = { app, server, io };
