import fs from 'node:fs';
import path from 'node:path';

const envFileKeys = new Set();

/**
 * Loads key=value pairs from a local .env file without overriding variables
 * already set in the OS environment. Keys previously loaded from .env are
 * refreshed cleanly when reloaded. Never logs secret values.
 */
export function loadEnvFile(envPath = path.resolve(process.cwd(), '.env')) {
  for (const key of envFileKeys) {
    delete process.env[key];
  }
  envFileKeys.clear();

  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    if (Object.prototype.hasOwnProperty.call(process.env, key)) continue;
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
    envFileKeys.add(key);
  }
}

export function getSmsConfig(envPath) {
  if (envPath) {
    loadEnvFile(envPath);
  }

  const preferred = (process.env.SMS_PROVIDER || 'auto').trim().toLowerCase();
  const forceDemo = /^(1|true|yes)$/i.test((process.env.FORCE_DEMO_MODE || '').trim());

  // Fast2SMS config (India +91, Quick SMS route=q needs no DLT)
  const fast2smsApiKey = (process.env.FAST2SMS_API_KEY || '').trim();
  const fast2smsRoute = (process.env.FAST2SMS_ROUTE || 'q').trim() || 'q';
  const fast2smsConfigured = fast2smsApiKey.length >= 16;

  // Twilio config (International + India)
  const accountSid = (process.env.TWILIO_ACCOUNT_SID || '').trim();
  const authToken = (process.env.TWILIO_AUTH_TOKEN || '').trim();
  const fromNumber = (process.env.TWILIO_FROM_NUMBER || '').trim();
  const messagingServiceSid = (process.env.TWILIO_MESSAGING_SERVICE_SID || '').trim();
  const twilioHasAccount = accountSid.startsWith('AC') && authToken.length >= 16;
  const twilioHasSender = fromNumber.length >= 6 || messagingServiceSid.startsWith('MG');
  const twilioConfigured = twilioHasAccount && twilioHasSender;

  let provider = null;
  if (preferred === 'fast2sms' && fast2smsConfigured) {
    provider = 'fast2sms';
  } else if (preferred === 'twilio' && twilioConfigured) {
    provider = 'twilio';
  } else if (preferred === 'auto') {
    if (fast2smsConfigured) provider = 'fast2sms';
    else if (twilioConfigured) provider = 'twilio';
  }

  const configured = provider !== null;

  let senderLabel = null;
  if (provider === 'fast2sms') {
    senderLabel = `Fast2SMS Quick SMS (route=${fast2smsRoute})`;
  } else if (provider === 'twilio') {
    if (messagingServiceSid.startsWith('MG')) {
      senderLabel = `Messaging Service ••••${messagingServiceSid.slice(-4)}`;
    } else if (fromNumber) {
      senderLabel = `••••${fromNumber.slice(-4)}`;
    }
  }

  const missing = [];
  if (!configured) {
    if (preferred === 'fast2sms') {
      if (!fast2smsApiKey) missing.push('FAST2SMS_API_KEY');
      else missing.push('FAST2SMS_API_KEY (looks too short)');
    } else if (preferred === 'twilio') {
      if (!accountSid) missing.push('TWILIO_ACCOUNT_SID');
      else if (!accountSid.startsWith('AC')) missing.push('TWILIO_ACCOUNT_SID (must start with AC)');
      if (!authToken) missing.push('TWILIO_AUTH_TOKEN');
      if (!twilioHasSender) missing.push('TWILIO_FROM_NUMBER or TWILIO_MESSAGING_SERVICE_SID');
    } else {
      missing.push('FAST2SMS_API_KEY (for India +91 via Fast2SMS)');
      missing.push('OR TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN + TWILIO_FROM_NUMBER (for Twilio)');
    }
  }

  return {
    provider,
    configured,
    forceDemo,
    mode: configured && !forceDemo ? 'live' : 'demo',
    senderLabel,
    missing,
    fast2sms: {
      apiKey: fast2smsApiKey,
      route: fast2smsRoute,
    },
    twilio: {
      accountSid,
      authToken,
      fromNumber,
      messagingServiceSid,
    },
  };
}
