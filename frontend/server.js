const express = require('express');
const path = require('path');
const { createAuth } = require('./auth');

const PORT = parseInt(process.env.PORT || '5001', 10);
const HOST = process.env.HOST || '0.0.0.0';
// Where the Flask backend lives, as seen from this server (not the browser).
const BACKEND_URL = (process.env.BACKEND_URL || 'http://127.0.0.1:5000').replace(/\/+$/, '');
// Research runs can take several minutes.
const PROXY_TIMEOUT_MS = parseInt(process.env.PROXY_TIMEOUT_MS || '600000', 10);

const app = express();
app.disable('x-powered-by');
// Only trust X-Forwarded-* headers when running behind a reverse proxy
// (set TRUST_PROXY=1 for one proxy hop). Trusting them otherwise lets clients
// spoof their IP and dodge the login attempt limit.
const TRUST_PROXY = process.env.TRUST_PROXY || 'false';
app.set('trust proxy', /^\d+$/.test(TRUST_PROXY) ? Number(TRUST_PROXY) : TRUST_PROXY === 'true');

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.get('/healthz', (req, res) => res.json({ status: 'ok' }));

// Shared-password login. Required in production unless explicitly disabled.
const APP_PASSWORD = process.env.APP_PASSWORD || '';
const AUTH_DISABLED = process.env.AUTH_DISABLED === 'true';
if (APP_PASSWORD) {
  if (!process.env.SESSION_SECRET) {
    console.warn('[auth] SESSION_SECRET not set: everyone is signed out when the server restarts.');
  }
  app.use(
    createAuth({
      password: APP_PASSWORD,
      secret: process.env.SESSION_SECRET,
      sessionDays: parseFloat(process.env.SESSION_DAYS || '7'),
      secureCookies: process.env.COOKIE_SECURE || 'auto',
    })
  );
} else if (process.env.NODE_ENV === 'production' && !AUTH_DISABLED) {
  console.error('[auth] APP_PASSWORD is not set. Set it in .env, or set AUTH_DISABLED=true to run without a login.');
  process.exit(1);
} else {
  console.warn('[auth] APP_PASSWORD not set: login is disabled and the site is open to anyone who can reach it.');
  app.post('/logout', (req, res) => res.redirect(303, '/'));
}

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
