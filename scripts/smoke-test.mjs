import assert from 'node:assert/strict';
import {
  buildSosMessage,
  normalizePhoneNumber,
  validateAndPrepareSosPayload,
} from '../server/sosMessage.js';

// 1. Phone normalization tests
const us = normalizePhoneNumber('(415) 555-0199', 'US');
assert.equal(us.valid, true);
assert.equal(us.e164, '+14155550199');

const inNum = normalizePhoneNumber('+91 98765 43210', 'IN');
assert.equal(inNum.valid, true);
assert.equal(inNum.e164, '+919876543210');

const invalid = normalizePhoneNumber('12345', 'US');
assert.equal(invalid.valid, false);

// 2. Deduplication test across equivalent formats
const dedup = validateAndPrepareSosPayload({
  reason: 'Other',
  otherDetail: 'Stuck in elevator',
  defaultCountry: 'US',
  timestampText: '2026-12-22 19:00 UTC+05:30',
  location: { latitude: 12.971599, longitude: 77.594566, accuracy: 18 },
  recipients: [
    { id: 'c1', label: 'Alice', phone: '+1 (415) 555-0199', source: 'saved' },
    { id: 'o1', label: 'One-time', phone: '4155550199', source: 'one-time' },
    { id: 'c2', label: 'Priya', phone: '+91 98765 43210', source: 'saved' },
  ],
});
assert.equal(dedup.ok, true);
assert.equal(dedup.data.recipients.length, 2);
assert.equal(dedup.data.duplicates.length, 1);
assert.ok(dedup.data.message.includes('Other (Stuck in elevator)'));
assert.ok(dedup.data.message.includes('https://maps.google.com/?q=12.971599,77.594566'));

// 3. Send without location allowed
const noLoc = buildSosMessage({
  reason: 'Personal Safety',
  otherDetail: '',
  timestampText: '2026-12-22 19:00',
  location: null,
});
assert.ok(noLoc.includes('Location: Not available'));

// 4. Invalid reason rejected
const badReason = validateAndPrepareSosPayload({
  reason: 'Unknown',
  recipients: [{ label: 'Alice', phone: '+14155550199' }],
});
assert.equal(badReason.ok, false);

// 5. Invalid recipient rejected
const badPhone = validateAndPrepareSosPayload({
  reason: 'Fire',
  recipients: [{ label: 'Bad', phone: '555' }],
});
assert.equal(badPhone.ok, false);

import { getSmsConfig } from '../server/env.js';

// 6. Provider selection tests (without real network calls)
const origF2S = process.env.FAST2SMS_API_KEY;
const origPref = process.env.SMS_PROVIDER;
delete process.env.FAST2SMS_API_KEY;
process.env.SMS_PROVIDER = 'auto';
assert.equal(getSmsConfig().mode, 'demo');

process.env.FAST2SMS_API_KEY = 'demo_test_key_placeholder_123456';
const f2sCfg = getSmsConfig();
assert.equal(f2sCfg.mode, 'live');
assert.equal(f2sCfg.provider, 'fast2sms');

if (origF2S === undefined) delete process.env.FAST2SMS_API_KEY;
else process.env.FAST2SMS_API_KEY = origF2S;
if (origPref === undefined) delete process.env.SMS_PROVIDER;
else process.env.SMS_PROVIDER = origPref;

console.log('All server validation and deduplication checks passed.');
