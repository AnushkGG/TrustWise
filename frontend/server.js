const express = require('express');
const path = require('path');

const PORT = parseInt(process.env.PORT || '5001', 10);
const HOST = process.env.HOST || '0.0.0.0';
// Where the Flask backend lives, as seen from this server (not the browser).
const BACKEND_URL = (process.env.BACKEND_URL || 'http://127.0.0.1:5000').replace(/\/+$/, '');
// Research runs can take several minutes.
const PROXY_TIMEOUT_MS = parseInt(process.env.PROXY_TIMEOUT_MS || '600000', 10);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.get('/healthz', (req, res) => res.json({ status: 'ok' }));

// Same-origin API proxy: the browser calls /api/*, this server forwards it to
// the backend. No CORS and no backend port exposed to the internet.
app.use('/api', express.raw({ type: '*/*', limit: '1mb' }), async (req, res) => {
  const target = BACKEND_URL + req.originalUrl;
  const headers = {};
  for (const name of ['content-type', 'accept', 'authorization']) {
    if (req.headers[name]) headers[name] = req.headers[name];
  }
  try {
    const upstream = await fetch(target, {
      method: req.method,
      headers,
      body: ['GET', 'HEAD'].includes(req.method) || !req.body?.length ? undefined : req.body,
      signal: AbortSignal.timeout(PROXY_TIMEOUT_MS),
    });
    res.status(upstream.status);
    const ct = upstream.headers.get('content-type');
    if (ct) res.setHeader('Content-Type', ct);
    res.send(Buffer.from(await upstream.arrayBuffer()));
  } catch (err) {
    const timedOut = err.name === 'TimeoutError';
    console.error(`[proxy] ${req.method} ${req.originalUrl} failed: ${err.message}`);
    res.status(timedOut ? 504 : 502).json({
      success: false,
      error: timedOut ? 'Backend timed out.' : 'Backend is unavailable.',
    });
  }
});

app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const server = app.listen(PORT, HOST, () => {
  console.log(`TrustWise frontend on http://${HOST}:${PORT} (API -> ${BACKEND_URL})`);
});
// Long-running research requests must not be cut off by Node's defaults.
server.requestTimeout = PROXY_TIMEOUT_MS + 10000;
server.headersTimeout = 65000;

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => server.close(() => process.exit(0)));
}
