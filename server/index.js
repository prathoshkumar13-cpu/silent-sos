import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnvFile, getSmsConfig } from './env.js';
import { validateAndPrepareSosPayload } from './sosMessage.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

const ENV_PATH = path.join(ROOT_DIR, '.env');
loadEnvFile(ENV_PATH);

const PORT = Number(process.env.PORT || 3001);
const HOST =
  (process.env.HOST || '').trim() ||
  (process.env.RENDER ||
  process.env.RAILWAY_ENVIRONMENT ||
  process.env.FLY_APP_NAME ||
  process.env.NODE_ENV === 'production'
    ? '0.0.0.0'
    : '127.0.0.1');
const HTTPS_PORT = Number(process.env.HTTPS_PORT || 3443);
const HTTPS_KEY_PATH = path.resolve(
  ROOT_DIR,
  (process.env.HTTPS_KEY_PATH || '').trim() || 'certs/key.pem'
);
const HTTPS_CERT_PATH = path.resolve(
  ROOT_DIR,
  (process.env.HTTPS_CERT_PATH || '').trim() || 'certs/cert.pem'
);
const MAX_BODY_BYTES = 32 * 1024;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 10;

const rateBuckets = new Map();

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

function setSecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'geolocation=(self)');
  res.setHeader('Cache-Control', 'no-store');
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.statusCode = statusCode;
  setSecurityHeaders(res);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Length', Buffer.byteLength(body));
  res.end(body);
}

function checkRateLimit(clientKey) {
  const now = Date.now();
  const bucket = rateBuckets.get(clientKey);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(clientKey, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { allowed: true };
  }
  if (bucket.count >= RATE_LIMIT_MAX_REQUESTS) {
    const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    return { allowed: false, retryAfterSec };
  }
  bucket.count += 1;
  return { allowed: true };
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function sanitizeTwilioError(data, httpStatus) {
  const code = data?.code;
  if (code === 21608) {
    return 'Unverified recipient number on a Twilio trial account. Verify it in Twilio Console or upgrade the account.';
  }
  if (code === 21211 || code === 21614) {
    return 'Provider rejected this number as invalid or unable to receive SMS.';
  }
  if (code === 21408) {
    return 'SMS permission is not enabled for this recipient region in Twilio.';
  }
  if (code === 20003) {
    return 'Twilio authentication failed. Check TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN.';
  }
  if (code === 21606 || code === 21659) {
    return 'Sender number is invalid or not SMS-capable in Twilio.';
  }
  if (typeof data?.message === 'string' && data.message.trim()) {
    return data.message.trim().slice(0, 180);
  }
  return `Provider returned HTTP ${httpStatus}.`;
}

async function sendViaFast2Sms(fast2smsConfig, toE164, bodyText) {
  const indianMatch = /^\+91(\d{10})$/.exec(toE164);
  if (!indianMatch) {
    return {
      status: 'failed',
      providerStatus: 'unsupported_region',
      error:
        'Fast2SMS Quick SMS only supports Indian (+91) 10-digit mobile numbers. Configure Twilio for international numbers.',
      errorCode: 'UNSUPPORTED_REGION',
    };
  }

  const localNumber = indianMatch[1];
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);

  try {
    const response = await fetch('https://www.fast2sms.com/dev/bulkV2', {
      method: 'POST',
      headers: {
        Authorization: fast2smsConfig.apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        route: fast2smsConfig.route || 'q',
        message: bodyText,
        numbers: localNumber,
      }),
      signal: controller.signal,
    });

    const data = await response.json().catch(() => ({}));
    const rawMsg = Array.isArray(data?.message)
      ? data.message.join(' ')
      : typeof data?.message === 'string'
        ? data.message
        : '';

    if (!response.ok || data?.return !== true) {
      let friendly = rawMsg.trim().slice(0, 180) || `Fast2SMS returned HTTP ${response.status}.`;
      if (/invalid authentication|authorization/i.test(friendly) || response.status === 401) {
        friendly = 'Fast2SMS API key was rejected. Check FAST2SMS_API_KEY in .env.';
      } else if (/recharge|balance|insufficient|credit|minimum/i.test(friendly)) {
        friendly = `Fast2SMS rejected send: ${friendly} Top up your Fast2SMS wallet to unlock sending.`;
      }
      return {
        status: 'failed',
        providerStatus: 'failed',
        error: friendly,
        errorCode: data?.status_code || response.status,
      };
    }

    return {
      status: 'sent',
      providerStatus: 'submitted',
      messageSid: typeof data?.request_id === 'string' ? data.request_id : null,
      error: null,
    };
  } catch (err) {
    const isTimeout = err && err.name === 'AbortError';
    return {
      status: 'failed',
      providerStatus: 'error',
      error: isTimeout
        ? 'Timed out waiting for Fast2SMS response.'
        : 'Network error while contacting Fast2SMS.',
      errorCode: isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR',
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function sendViaTwilio(twilioConfig, toE164, bodyText) {
  const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(
    twilioConfig.accountSid
  )}/Messages.json`;

  const params = new URLSearchParams({
    To: toE164,
    Body: bodyText,
  });

  if (twilioConfig.messagingServiceSid) {
    params.set('MessagingServiceSid', twilioConfig.messagingServiceSid);
  } else {
    params.set('From', twilioConfig.fromNumber);
  }

  const authHeader = Buffer.from(`${twilioConfig.accountSid}:${twilioConfig.authToken}`).toString('base64');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${authHeader}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
      signal: controller.signal,
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      return {
        status: 'failed',
        providerStatus: data?.status || 'failed',
        error: sanitizeTwilioError(data, response.status),
        errorCode: data?.code || response.status,
      };
    }

    return {
      status: 'sent',
      providerStatus: data?.status || 'queued',
      messageSid: typeof data?.sid === 'string' ? data.sid : null,
      error: null,
    };
  } catch (err) {
    const isTimeout = err && err.name === 'AbortError';
    return {
      status: 'failed',
      providerStatus: 'error',
      error: isTimeout
        ? 'Timed out waiting for messaging provider response.'
        : 'Network error while contacting messaging provider.',
      errorCode: isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR',
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function handleApiStatus(res) {
  const config = getSmsConfig(ENV_PATH);
  sendJson(res, 200, {
    ok: true,
    mode: config.mode,
    configured: config.configured,
    forceDemo: config.forceDemo,
    provider: config.provider,
    senderLabel: config.senderLabel,
    missing: config.configured ? [] : config.missing,
    retentionNotice:
      'Emergency location and message contents are processed in memory only and are never saved or logged by this server.',
  });
}

async function handleApiSos(req, res) {
  const clientIp = req.socket.remoteAddress || 'local';
  const rate = checkRateLimit(clientIp);
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSec));
    sendJson(res, 429, {
      ok: false,
      error: `Too many requests. Please wait ${rate.retryAfterSec}s before trying again.`,
    });
    return;
  }

  let rawBody;
  try {
    rawBody = await readJsonBody(req);
  } catch (err) {
    if (err?.message === 'PAYLOAD_TOO_LARGE') {
      sendJson(res, 413, { ok: false, error: 'Request payload is too large.' });
      return;
    }
    sendJson(res, 400, { ok: false, error: 'Request body must be valid JSON.' });
    return;
  }

  const prepared = validateAndPrepareSosPayload(rawBody);
  if (!prepared.ok) {
    sendJson(res, prepared.status, {
      ok: false,
      error: prepared.error,
      invalidRecipients: prepared.invalidRecipients || [],
    });
    return;
  }

  const { reason, message, recipients, duplicates, location } = prepared.data;
  const config = getSmsConfig(ENV_PATH);
  const isLive = config.mode === 'live';

  let results;
  if (isLive) {
    results = await Promise.all(
      recipients.map(async (recipient) => {
        const outcome =
          config.provider === 'fast2sms'
            ? await sendViaFast2Sms(config.fast2sms, recipient.e164, message)
            : await sendViaTwilio(config.twilio, recipient.e164, message);
        return {
          id: recipient.id,
          label: recipient.label,
          phone: recipient.displayPhone,
          e164: recipient.e164,
          source: recipient.source,
          ...outcome,
        };
      })
    );
  } else {
    // Honest demo mode: never claim a real message was sent.
    results = recipients.map((recipient) => ({
      id: recipient.id,
      label: recipient.label,
      phone: recipient.displayPhone,
      e164: recipient.e164,
      source: recipient.source,
      status: 'demo',
      providerStatus: 'simulated',
      messageSid: null,
      error: null,
      note: 'Demo mode: no real SMS was sent because no provider is configured.',
    }));
  }

  const summary = {
    total: results.length,
    sent: results.filter((r) => r.status === 'sent').length,
    failed: results.filter((r) => r.status === 'failed').length,
    demo: results.filter((r) => r.status === 'demo').length,
    duplicatesSkipped: duplicates.length,
  };

  sendJson(res, 200, {
    ok: true,
    mode: config.mode,
    provider: isLive ? config.provider : null,
    reason,
    locationIncluded: Boolean(location),
    message,
    summary,
    results,
    duplicatesSkipped: duplicates,
    completedAt: new Date().toISOString(),
  });
}

function serveStaticFile(reqPath, res) {
  if (!fs.existsSync(DIST_DIR)) {
    sendJson(res, 404, {
      ok: false,
      error: 'Frontend build not found. Run "npm run build" first or use "npm run dev".',
    });
    return;
  }

  const safePath = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(DIST_DIR, safePath === '/' ? 'index.html' : safePath);

  if (!filePath.startsWith(DIST_DIR)) {
    sendJson(res, 403, { ok: false, error: 'Forbidden' });
    return;
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    // SPA fallback only for non-asset routes
    if (path.extname(safePath)) {
      sendJson(res, 404, { ok: false, error: 'Not found' });
      return;
    }
    filePath = path.join(DIST_DIR, 'index.html');
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  res.statusCode = 200;
  res.setHeader('Content-Type', contentType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'geolocation=(self)');
  if (ext === '.html') {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
  } else {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  }

  fs.createReadStream(filePath).pipe(res);
}

async function requestHandler(req, res) {
  const protocol = req.socket?.encrypted ? 'https' : 'http';
  const urlObj = new URL(req.url || '/', `${protocol}://${req.headers.host || 'localhost'}`);
  const pathname = urlObj.pathname;

  if (req.method === 'GET' && pathname === '/api/status') {
    await handleApiStatus(res);
    return;
  }

  if (req.method === 'POST' && pathname === '/api/sos') {
    await handleApiSos(req, res);
    return;
  }

  if (pathname.startsWith('/api/')) {
    sendJson(res, 404, { ok: false, error: 'API endpoint not found.' });
    return;
  }

  if (req.method === 'GET' || req.method === 'HEAD') {
    serveStaticFile(pathname, res);
    return;
  }

  sendJson(res, 405, { ok: false, error: 'Method not allowed.' });
}

function getLocalLanIps() {
  const ips = [];
  const interfaces = os.networkInterfaces();
  for (const list of Object.values(interfaces)) {
    if (!list) continue;
    for (const addr of list) {
      if (addr.family === 'IPv4' && !addr.internal) {
        ips.push(addr.address);
      }
    }
  }
  return ips;
}

const server = http.createServer(requestHandler);

server.listen(PORT, HOST, () => {
  const config = getSmsConfig(ENV_PATH);
  const providerName = config.provider === 'fast2sms' ? 'Fast2SMS' : config.provider === 'twilio' ? 'Twilio' : null;
  const modeLabel = config.mode === 'live' ? `LIVE (${providerName} configured)` : 'DEMO (no SMS provider configured)';
  // Intentionally logs only server address and mode — never contact or location data.
  console.log(`Silent SOS HTTP listening on  http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT} — mode: ${modeLabel}`);
});

if (fs.existsSync(HTTPS_KEY_PATH) && fs.existsSync(HTTPS_CERT_PATH)) {
  try {
    const httpsServer = https.createServer(
      {
        key: fs.readFileSync(HTTPS_KEY_PATH),
        cert: fs.readFileSync(HTTPS_CERT_PATH),
      },
      requestHandler
    );
    httpsServer.listen(HTTPS_PORT, '0.0.0.0', () => {
      console.log(`Silent SOS HTTPS listening on https://localhost:${HTTPS_PORT} (geolocation enabled)`);
      for (const ip of getLocalLanIps()) {
        console.log(`  Phone / LAN HTTPS URL:      https://${ip}:${HTTPS_PORT}`);
      }
    });
  } catch (err) {
    console.error('Could not start HTTPS server:', err instanceof Error ? err.message : err);
  }
} else {
  console.log('HTTPS disabled (run "npm run cert" to generate local certs for phone geolocation).');
}

export default server;
