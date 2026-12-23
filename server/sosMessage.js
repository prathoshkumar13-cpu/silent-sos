import { parsePhoneNumberFromString } from 'libphonenumber-js/min';

export const ALLOWED_REASONS = new Set([
  'Fire',
  'Flood',
  'Medical Emergency',
  'Accident',
  'Personal Safety',
  'Other',
]);

export function sanitizeSingleLine(value, maxLen = 120) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, maxLen);
}

export function normalizePhoneNumber(rawInput, defaultCountry = 'US') {
  if (typeof rawInput !== 'string') {
    return { valid: false, error: 'Phone number is required.' };
  }
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { valid: false, error: 'Phone number is required.' };
  }

  // Strip common formatting punctuation while preserving a leading +
  const candidate = trimmed.startsWith('+')
    ? `+${trimmed.slice(1).replace(/[^\d]/g, '')}`
    : trimmed.startsWith('00')
      ? `+${trimmed.slice(2).replace(/[^\d]/g, '')}`
      : trimmed;

  const parsed = parsePhoneNumberFromString(
    candidate,
    candidate.startsWith('+') ? undefined : defaultCountry
  );

  if (!parsed || !parsed.isValid()) {
    return {
      valid: false,
      error: 'Enter a valid phone number (include country code, e.g. +1 or +91).',
    };
  }

  return {
    valid: true,
    e164: parsed.number,
    display: parsed.formatInternational(),
  };
}

export function sanitizeLocation(rawLocation) {
  if (!rawLocation || typeof rawLocation !== 'object') return null;
  const lat = Number(rawLocation.latitude);
  const lng = Number(rawLocation.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;

  const rawAcc = Number(rawLocation.accuracy);
  const accuracy = Number.isFinite(rawAcc) && rawAcc >= 0 ? Math.round(rawAcc) : null;

  return {
    latitude: Number(lat.toFixed(6)),
    longitude: Number(lng.toFixed(6)),
    accuracy,
  };
}

export function buildMapUrl(location) {
  if (!location) return null;
  return `https://maps.google.com/?q=${location.latitude},${location.longitude}`;
}

export function formatTimestamp(rawTimestamp) {
  if (typeof rawTimestamp === 'string' && rawTimestamp.trim()) {
    const safe = sanitizeSingleLine(rawTimestamp, 64);
    if (safe) return safe;
  }
  return new Date().toISOString();
}

export function buildSosMessage({
  reason,
  otherDetail,
  timestampText,
  location,
  manualLocation,
}) {
  const cleanDetail = sanitizeSingleLine(otherDetail, 120);
  const cleanManualLocation = sanitizeSingleLine(manualLocation, 120);
  const reasonLine =
    reason === 'Other' && cleanDetail ? `Other (${cleanDetail})` : reason;

  const lines = [
    'SOS — Silent Emergency Alert',
    `Reason: ${reasonLine}`,
    `Time: ${timestampText}`,
  ];

  const mapUrl = buildMapUrl(location);
  if (location && mapUrl) {
    const accText = location.accuracy != null ? ` (±${location.accuracy}m)` : '';
    lines.push(`Location: ${mapUrl}${accText}`);
  } else if (cleanManualLocation) {
    lines.push(`Location: ${cleanManualLocation}`);
  } else {
    lines.push('Location: Not available');
  }

  lines.push('Please check on me or contact local emergency services.');
  return lines.join('\n');
}

export function validateAndPrepareSosPayload(body) {
  if (!body || typeof body !== 'object') {
    return { ok: false, status: 400, error: 'Invalid request payload.' };
  }

  const reason = sanitizeSingleLine(body.reason, 40);
  if (!ALLOWED_REASONS.has(reason)) {
    return { ok: false, status: 400, error: 'Please select a valid emergency reason.' };
  }

  const otherDetail = reason === 'Other' ? sanitizeSingleLine(body.otherDetail, 120) : '';
  const defaultCountry =
    typeof body.defaultCountry === 'string' && /^[A-Z]{2}$/.test(body.defaultCountry)
      ? body.defaultCountry
      : 'US';
  const timestampText = formatTimestamp(body.timestampText);
  const location = sanitizeLocation(body.location);
  const manualLocation = sanitizeSingleLine(body.manualLocation, 120);

  if (!Array.isArray(body.recipients) || body.recipients.length === 0) {
    return { ok: false, status: 400, error: 'Add at least one recipient.' };
  }
  if (body.recipients.length > 25) {
    return { ok: false, status: 400, error: 'Maximum 25 recipients per alert.' };
  }

  const seenNumbers = new Map();
  const recipients = [];
  const duplicates = [];
  const invalidRecipients = [];

  for (const item of body.recipients) {
    const label = sanitizeSingleLine(item?.label || item?.name || '', 60) || 'Recipient';
    const source = item?.source === 'one-time' ? 'one-time' : 'saved';
    const rawPhone = typeof item?.phone === 'string' ? item.phone : '';
    const itemCountry =
      typeof item?.defaultCountry === 'string' && /^[A-Z]{2}$/.test(item.defaultCountry)
        ? item.defaultCountry
        : defaultCountry;

    const normalized = normalizePhoneNumber(rawPhone, itemCountry);
    if (!normalized.valid) {
      invalidRecipients.push({
        id: sanitizeSingleLine(item?.id || '', 80) || rawPhone,
        label,
        phone: sanitizeSingleLine(rawPhone, 40),
        source,
        error: normalized.error,
      });
      continue;
    }

    if (seenNumbers.has(normalized.e164)) {
      duplicates.push({
        label,
        phone: normalized.display,
        e164: normalized.e164,
        duplicateOf: seenNumbers.get(normalized.e164),
      });
      continue;
    }

    seenNumbers.set(normalized.e164, label);
    recipients.push({
      id: sanitizeSingleLine(item?.id || '', 80) || normalized.e164,
      label,
      e164: normalized.e164,
      displayPhone: normalized.display,
      source,
    });
  }

  if (invalidRecipients.length > 0) {
    return {
      ok: false,
      status: 400,
      error: `Invalid phone number for: ${invalidRecipients.map((r) => r.label).join(', ')}.`,
      invalidRecipients,
    };
  }

  if (recipients.length === 0) {
    return { ok: false, status: 400, error: 'No valid recipients to notify.' };
  }

  const message = buildSosMessage({
    reason,
    otherDetail,
    timestampText,
    location,
    manualLocation,
  });

  return {
    ok: true,
    data: {
      reason,
      otherDetail,
      timestampText,
      location,
      manualLocation,
      mapUrl: buildMapUrl(location),
      message,
      recipients,
      duplicates,
    },
  };
}
