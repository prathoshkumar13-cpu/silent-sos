import type { EmergencyContact } from '../types';
import type { CountryCode } from 'libphonenumber-js/min';

const CONTACTS_KEY = 'silent-sos:contacts:v1';
const THEME_KEY = 'silent-sos:theme';
const COUNTRY_KEY = 'silent-sos:default-country';
const CONFIRM_MODE_KEY = 'silent-sos:confirm-mode';

export function loadContacts(): EmergencyContact[] {
  try {
    const raw = localStorage.getItem(CONTACTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is EmergencyContact =>
        item &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.phone === 'string' &&
        typeof item.displayPhone === 'string'
    );
  } catch {
    return [];
  }
}

export function saveContacts(contacts: EmergencyContact[]): void {
  try {
    localStorage.setItem(CONTACTS_KEY, JSON.stringify(contacts));
  } catch {
    // storage quota or private mode
  }
}

export function clearAllContactsStorage(): void {
  try {
    localStorage.removeItem(CONTACTS_KEY);
  } catch {
    // ignore
  }
}

export function loadTheme(): 'light' | 'dark' {
  try {
    return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function saveTheme(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
}

export function loadStoredCountry(): CountryCode | null {
  try {
    const value = localStorage.getItem(COUNTRY_KEY);
    return value && /^[A-Z]{2}$/.test(value) ? (value as CountryCode) : null;
  } catch {
    return null;
  }
}

export function saveStoredCountry(code: CountryCode): void {
  try {
    localStorage.setItem(COUNTRY_KEY, code);
  } catch {
    // ignore
  }
}

export type ConfirmMode = 'hold' | 'tap';

export function loadConfirmMode(): ConfirmMode {
  try {
    return localStorage.getItem(CONFIRM_MODE_KEY) === 'tap' ? 'tap' : 'hold';
  } catch {
    return 'hold';
  }
}

export function saveConfirmMode(mode: ConfirmMode): void {
  try {
    localStorage.setItem(CONFIRM_MODE_KEY, mode);
  } catch {
    // ignore
  }
}
