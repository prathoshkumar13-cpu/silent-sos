import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/min';
import type { EmergencyReason, LocationSnapshot } from '../types';

export const COUNTRY_OPTIONS: { code: CountryCode; label: string; dial: string }[] = [
  { code: 'IN', label: 'India', dial: '+91' },
  { code: 'US', label: 'United States', dial: '+1' },
  { code: 'GB', label: 'United Kingdom', dial: '+44' },
  { code: 'CA', label: 'Canada', dial: '+1' },
  { code: 'AU', label: 'Australia', dial: '+61' },
  { code: 'SG', label: 'Singapore', dial: '+65' },
  { code: 'AE', label: 'UAE', dial: '+971' },
  { code: 'DE', label: 'Germany', dial: '+49' },
  { code: 'FR', label: 'France', dial: '+33' },
  { code: 'JP', label: 'Japan', dial: '+81' },
];

export function detectDefaultCountry(): CountryCode {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (tz.includes('Kolkata') || tz.includes('Calcutta')) return 'IN';
    if (tz.includes('London')) return 'GB';
    if (tz.includes('Sydney') || tz.includes('Melbourne')) return 'AU';
    if (tz.includes('Singapore')) return 'SG';
    if (tz.includes('Dubai')) return 'AE';
    if (tz.includes('Berlin')) return 'DE';
    if (tz.includes('Paris')) return 'FR';
    if (tz.includes('Tokyo')) return 'JP';
    if (tz.includes('Toronto') || tz.includes('Vancouver')) return 'CA';
    const lang = navigator.language || '';
    const region = lang.split('-')[1]?.toUpperCase() as CountryCode | undefined;
    if (region && COUNTRY_OPTIONS.some((c) => c.code === region)) {
      return region;
    }
  } catch {
    // ignore
  }
  return 'US';
}

export function validatePhone(
  rawInput: string,
  defaultCountry: CountryCode
):
  | { valid: true; e164: string; display: string }
  | { valid: false; error: string } {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { valid: false, error: 'Enter a phone number.' };
  }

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
      error: 'Enter a valid number (include country code, e.g. +91 or +1).',
    };
  }

  return {
    valid: true,
    e164: parsed.number,
    display: parsed.formatInternational(),
  };
}

export function sanitizeSingleLine(value: string, maxLen = 120): string {
  return value.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, maxLen);
}

export function formatLocalTimestamp(date = new Date()): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      timeZoneName: 'short',
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

export function buildMapUrl(location: LocationSnapshot | null): string | null {
  if (!location) return null;
  return `https://maps.google.com/?q=${location.latitude.toFixed(6)},${location.longitude.toFixed(6)}`;
}

export function buildPreviewMessage(params: {
  reason: EmergencyReason;
  otherDetail: string;
  timestampText: string;
  location: LocationSnapshot | null;
  manualLocation?: string;
}): string {
  const cleanDetail = sanitizeSingleLine(params.otherDetail, 120);
  const cleanManual = sanitizeSingleLine(params.manualLocation || '', 120);
  const reasonLine =
    params.reason === 'Other' && cleanDetail
      ? `Other (${cleanDetail})`
      : params.reason;

  const lines = [
    'SOS — Silent Emergency Alert',
    `Reason: ${reasonLine}`,
    `Time: ${params.timestampText}`,
  ];

  const mapUrl = buildMapUrl(params.location);
  if (params.location && mapUrl) {
    const acc = params.location.accuracy != null ? ` (±${Math.round(params.location.accuracy)}m)` : '';
    lines.push(`Location: ${mapUrl}${acc}`);
  } else if (cleanManual) {
    lines.push(`Location: ${cleanManual}`);
  } else {
    lines.push('Location: Not available');
  }

  lines.push('Please check on me or contact local emergency services.');
  return lines.join('\n');
}

export function buildSmsHref(phones: string[], body: string): string {
  const target = phones.join(',');
  return `sms:${target}?body=${encodeURIComponent(body)}`;
}

export function estimateSmsSegments(text: string): { length: number; segments: number; encoding: 'GSM-7' | 'Unicode' } {
  const isGsm = /^[\x20-\x7E\n\r£¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ€]*$/.test(text);
  const length = text.length;
  if (isGsm) {
    const segments = length <= 160 ? 1 : Math.ceil(length / 153);
    return { length, segments, encoding: 'GSM-7' };
  }
  const segments = length <= 70 ? 1 : Math.ceil(length / 67);
  return { length, segments, encoding: 'Unicode' };
}
