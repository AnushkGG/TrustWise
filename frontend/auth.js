// Shared-password login for TrustWise.
// One password (APP_PASSWORD) for everyone; a signed, HttpOnly cookie keeps
// people signed in for SESSION_DAYS. No database or extra dependencies.
const crypto = require('crypto');
const path = require('path');
const express = require('express');

const COOKIE = 'tw_session';
const MAX_FAILURES = 10; // per IP
const MAX_GLOBAL_FAILURES = 100; // across all IPs, in case IPs are rotated
const FAILURE_WINDOW_MS = 15 * 60 * 1000;

function sha256(s) {
  return crypto.createHash('sha256').update(String(s)).digest();
}

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

// Only allow same-site relative redirects ("/foo", not "//evil.com").
function safeNext(next) {
  return typeof next === 'string' && /^\/(?!\/|\\)/.test(next) ? next : '/';
}

function createAuth({ password, secret, sessionDays, secureCookies }) {
  const passwordHash = sha256(password);
  const key = secret || crypto.randomBytes(32).toString('hex');
  const maxAgeMs = sessionDays * 24 * 60 * 60 * 1000;
  const failures = new Map(); // ip -> { count, first }

  const sign = (value) => crypto.createHmac('sha256', key).update(value).digest('base64url');

  function issueToken() {
    const expires = String(Date.now() + maxAgeMs);
    return `${expires}.${sign(expires)}`;
  }

  function isValid(token) {
    if (!token) return false;
    const [expires, mac] = token.split('.');
    if (!expires || !mac) return false;
    const expected = Buffer.from(sign(expires));
    const given = Buffer.from(mac);
    if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return false;
    return Number(expires) > Date.now();
  }

  function cookieFlags(req) {
    const secure = secureCookies === 'true' || (secureCookies !== 'false' && req.secure);
    return `Path=/; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
  }

  function tooManyFailures(ip) {
    return over(ip, MAX_FAILURES) || over('*', MAX_GLOBAL_FAILURES);
  }

  function over(ip, limit) {
    const f = failures.get(ip);
    if (!f) return false;
    if (Date.now() - f.first > FAILURE_WINDOW_MS) {
      failures.delete(ip);
      return false;
    }
    return f.count >= limit;
  }

  function recordFailure(ip) {
    for (const k of [ip, '*']) {
      const f = failures.get(k);
      if (!f || Date.now() - f.first > FAILURE_WINDOW_MS) failures.set(k, { count: 1, first: Date.now() });
      else f.count += 1;
    }
  }

  const router = express.Router();
  const loginPage = path.join(__dirname, 'views', 'login.html');

  router.get('/login', (req, res) => {
    if (isValid(parseCookies(req.headers.cookie)[COOKIE])) return res.redirect(safeNext(req.query.next));
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(loginPage);
  });

  router.post('/login', express.urlencoded({ extended: false, limit: '4kb' }), (req, res) => {
    const ip = req.ip;
    const next = safeNext(req.body?.next);
    const back = (err) => `/login?error=${err}&next=${encodeURIComponent(next)}`;

    if (tooManyFailures(ip)) return res.redirect(303, back('locked'));

    const given = sha256(req.body?.password || '');
    if (!crypto.timingSafeEqual(given, passwordHash)) {
      recordFailure(ip);
      return res.redirect(303, back('invalid'));
    }

    failures.delete(ip);
    res.setHeader(
      'Set-Cookie',
      `${COOKIE}=${issueToken()}; Max-Age=${Math.floor(maxAgeMs / 1000)}; ${cookieFlags(req)}`
    );
    res.redirect(303, next);
  });

  router.post('/logout', (req, res) => {
    res.setHeader('Set-Cookie', `${COOKIE}=; Max-Age=0; ${cookieFlags(req)}`);
    res.redirect(303, '/login');
  });

  // Everything registered after this requires a valid session.
  router.use((req, res, next) => {
    if (isValid(parseCookies(req.headers.cookie)[COOKIE])) return next();
    if (req.path.startsWith('/api/') || req.path === '/api') {
      return res.status(401).json({ success: false, error: 'Not signed in.' });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(401).end();
    res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);
  });

  return router;
}

module.exports = { createAuth };
