import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test';
process.env.NODE_ENV = 'test';

const { resilientFetch } = await import('../src/config/supabaseAdmin.js');
const { parseAllowedOrigins } = await import('../src/index.js');

test('parseAllowedOrigins trims, splits comma-separated lists, and strips trailing slashes', () => {
  assert.deepEqual(
    parseAllowedOrigins('https://pulselink.vercel.app/, http://localhost:5173/ , '),
    ['https://pulselink.vercel.app', 'http://localhost:5173']
  );
  assert.deepEqual(parseAllowedOrigins(''), ['http://localhost:5173']);
});

test('resilientFetch supports GET, POST JSON, 204 null-body responses, and surfaces network error codes', async () => {
  const server = http.createServer((req, res) => {
    if (req.url === '/no-content') {
      res.writeHead(204);
      res.end();
      return;
    }
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ method: req.method, body: Buffer.concat(chunks).toString('utf8') }));
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const getRes = await resilientFetch(`http://127.0.0.1:${port}/hello`);
    assert.equal(getRes.status, 200);
    assert.deepEqual(await getRes.json(), { method: 'GET', body: '' });

    const postRes = await resilientFetch(`http://127.0.0.1:${port}/rpc`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ping: true })
    });
    assert.equal(postRes.status, 200);
    assert.deepEqual(await postRes.json(), { method: 'POST', body: '{"ping":true}' });

    const emptyRes = await resilientFetch(`http://127.0.0.1:${port}/no-content`);
    assert.equal(emptyRes.status, 204);
    assert.equal(await emptyRes.text(), '');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }

  await assert.rejects(
    () => resilientFetch(`http://127.0.0.1:${port}/closed`),
    (err) => err.code === 'ECONNREFUSED' && err.message.includes('ECONNREFUSED')
  );
});
