#!/usr/bin/env node
// Writes public/config.js for static hosting (Vercel), where server.js does not run.
//
// Demo mode (sample results, no API calls) is on when:
//   - DEMO_MODE is true, or
//   - BACKEND_URL is not set.
// With BACKEND_URL set and DEMO_MODE off, the browser calls BACKEND_URL directly,
// so the backend must allow this site's origin in CORS_ORIGINS.
const fs = require('fs');
const path = require('path');

const truthy = (v) => /^(1|true|yes)$/i.test((v || '').trim());

const backendUrl = (process.env.BACKEND_URL || '').trim().replace(/\/+$/, '');
const demoMode = truthy(process.env.DEMO_MODE) || !backendUrl;
const config = { demoMode, apiBase: demoMode ? '' : backendUrl };

const out = path.join(__dirname, '..', 'public', 'config.js');
fs.writeFileSync(out, `window.TRUSTWISE_CONFIG = ${JSON.stringify(config)};\n`);

console.log(
  demoMode
    ? `[build-config] demo mode${backendUrl ? ' (DEMO_MODE=true)' : ' (no BACKEND_URL)'}`
    : `[build-config] live mode, API -> ${backendUrl}`
);
