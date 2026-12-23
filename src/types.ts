export type EmergencyReason =
  | 'Fire'
  | 'Flood'
  | 'Medical Emergency'
  | 'Accident'
  | 'Personal Safety'
  | 'Other';

export const EMERGENCY_REASONS: EmergencyReason[] = [
  'Fire',
  'Flood',
  'Medical Emergency',
  'Accident',
  'Personal Safety',
  'Other',
];

export interface EmergencyContact {
  id: string;
  name: string;
  phone: string; // E.164 formatted
  displayPhone: string;
  createdAt: string;
}

export interface LocationSnapshot {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  capturedAt: string;
}

export type LocationState =
  | { status: 'idle' }
  | { status: 'requesting' }
  | { status: 'ready'; data: LocationSnapshot }
  | { status: 'denied'; message: string }
  | { status: 'unavailable'; message: string }
  | { status: 'timeout'; message: string }
  | { status: 'unsupported'; message: string };

export interface ResolvedRecipient {
  id: string;
  label: string;
  phone: string; // raw or E.164
  e164: string;
  displayPhone: string;
  source: 'saved' | 'one-time';
}

export interface DuplicateNotice {
  label: string;
  phone: string;
  e164: string;
  duplicateOf: string;
}

export interface ServerStatus {
  mode: 'live' | 'demo';
  configured: boolean;
  forceDemo: boolean;
  provider: 'fast2sms' | 'twilio' | null;
  senderLabel: string | null;
  missing: string[];
  retentionNotice: string;
}

export interface DeliveryRecipientResult {
  id: string;
  label: string;
  phone: string;
  e164: string;
  source: 'saved' | 'one-time';
  status: 'sent' | 'failed' | 'demo';
  providerStatus: string;
  messageSid: string | null;
  error: string | null;
  note?: string;
}

export interface SosDispatchResult {
  mode: 'live' | 'demo';
  provider: 'fast2sms' | 'twilio' | null;
  reason: EmergencyReason;
  locationIncluded: boolean;
  message: string;
  summary: {
    total: number;
    sent: number;
    failed: number;
    demo: number;
    duplicatesSkipped: number;
  };
  results: DeliveryRecipientResult[];
  duplicatesSkipped: DuplicateNotice[];
  completedAt: string;
}

export type AppTab = 'sos' | 'contacts' | 'guide';
