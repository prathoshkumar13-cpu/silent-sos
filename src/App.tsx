import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CountryCode } from 'libphonenumber-js/min';
import {
  AlertCircle,
  Car,
  Check,
  CloudRain,
  ExternalLink,
  Flame,
  HeartPulse,
  HelpCircle,
  Info,
  Loader2,
  MapPin,
  MapPinOff,
  MessageSquare,
  RefreshCw,
  Shield,
  ShieldAlert,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  EMERGENCY_REASONS,
  type AppTab,
  type DeliveryRecipientResult,
  type DuplicateNotice,
  type EmergencyContact,
  type EmergencyReason,
  type LocationState,
  type ResolvedRecipient,
  type ServerStatus,
  type SosDispatchResult,
} from './types';
import {
  buildMapUrl,
  buildPreviewMessage,
  buildSmsHref,
  detectDefaultCountry,
  estimateSmsSegments,
  formatLocalTimestamp,
  sanitizeSingleLine,
  validatePhone,
  COUNTRY_OPTIONS,
} from './lib/sos';
import {
  clearAllContactsStorage,
  loadConfirmMode,
  loadContacts,
  loadStoredCountry,
  saveConfirmMode,
  saveContacts,
  saveStoredCountry,
  type ConfirmMode,
} from './lib/storage';
import { HoldToSendButton } from './components/HoldToSendButton';
import { ContactsView } from './components/ContactsView';
import { DeliveryStatusPanel } from './components/DeliveryStatusPanel';
import { SetupGuideView } from './components/SetupGuideView';

const REASON_META: Record<
  EmergencyReason,
  {
    icon: React.ComponentType<{ className?: string }>;
    badgeClass: string;
    selectedBadgeClass: string;
  }
> = {
  Fire: {
    icon: Flame,
    badgeClass: 'from-orange-50 to-rose-100 text-orange-600',
    selectedBadgeClass: 'from-orange-500 to-rose-600 text-white',
  },
  Flood: {
    icon: CloudRain,
    badgeClass: 'from-sky-50 to-blue-100 text-sky-600',
    selectedBadgeClass: 'from-sky-500 to-blue-600 text-white',
  },
  'Medical Emergency': {
    icon: HeartPulse,
    badgeClass: 'from-emerald-50 to-teal-100 text-emerald-600',
    selectedBadgeClass: 'from-emerald-500 to-teal-600 text-white',
  },
  Accident: {
    icon: Car,
    badgeClass: 'from-amber-50 to-yellow-100 text-amber-700',
    selectedBadgeClass: 'from-amber-500 to-orange-600 text-white',
  },
  'Personal Safety': {
    icon: Shield,
    badgeClass: 'from-indigo-50 to-blue-100 text-indigo-600',
    selectedBadgeClass: 'from-indigo-500 to-blue-700 text-white',
  },
  Other: {
    icon: HelpCircle,
    badgeClass: 'from-violet-50 to-slate-100 text-violet-600',
    selectedBadgeClass: 'from-violet-500 to-slate-700 text-white',
  },
};

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('sos');
  const [defaultCountry, setDefaultCountry] = useState<CountryCode>(
    () => loadStoredCountry() ?? detectDefaultCountry()
  );
  const [confirmMode, setConfirmMode] = useState<ConfirmMode>(() => loadConfirmMode());

  // Saved contacts (persisted in localStorage)
  const [contacts, setContacts] = useState<EmergencyContact[]>(() => loadContacts());

  // Selection state for saved contacts
  const [recipientScope, setRecipientScope] = useState<'all' | 'selected'>('all');
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>(() =>
    loadContacts().map((c) => c.id)
  );

  // Ephemeral SOS session state (never written to localStorage/sessionStorage)
  const [oneTimePhone, setOneTimePhone] = useState('');
  const [oneTimeSaveOpen, setOneTimeSaveOpen] = useState(false);
  const [oneTimeSaveName, setOneTimeSaveName] = useState('');
  const [oneTimeSaveError, setOneTimeSaveError] = useState<string | null>(null);
  const [reason, setReason] = useState<EmergencyReason>('Personal Safety');
  const [otherDetail, setOtherDetail] = useState('');
  const [timestampText, setTimestampText] = useState(() => formatLocalTimestamp());
  const [locationState, setLocationState] = useState<LocationState>({ status: 'idle' });
  const [locationSkippedByUser, setLocationSkippedByUser] = useState(false);
  const [manualLocation, setManualLocation] = useState('');

  // Server status & send state
  const [serverStatus, setServerStatus] = useState<ServerStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [sending, setSending] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [dispatchResult, setDispatchResult] = useState<SosDispatchResult | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const locationRequestedRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((text: string) => {
    setToastMessage(text);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 3200);
  }, []);

  // Force crisp luminous light theme always
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark');
    root.classList.add('light');
    root.style.colorScheme = 'light only';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', '#EEF4FC');
    }
    try {
      localStorage.removeItem('silent-sos:theme');
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    saveStoredCountry(defaultCountry);
  }, [defaultCountry]);

  useEffect(() => {
    saveConfirmMode(confirmMode);
  }, [confirmMode]);

  useEffect(() => {
    saveContacts(contacts);
  }, [contacts]);

  useEffect(() => {
    if (dispatchResult) return;
    const id = window.setInterval(() => setTimestampText(formatLocalTimestamp()), 30_000);
    return () => window.clearInterval(id);
  }, [dispatchResult]);

  // Check backend messaging provider status
  const fetchServerStatus = useCallback(async () => {
    setCheckingStatus(true);
    setStatusError(null);
    try {
      const res = await fetch('/api/status', { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || `Server returned HTTP ${res.status}`);
      }
      setServerStatus({
        mode: data.mode === 'live' ? 'live' : 'demo',
        configured: Boolean(data.configured),
        forceDemo: Boolean(data.forceDemo),
        provider:
          data.provider === 'fast2sms' || data.provider === 'twilio'
            ? data.provider
            : null,
        senderLabel: typeof data.senderLabel === 'string' ? data.senderLabel : null,
        missing: Array.isArray(data.missing) ? data.missing : [],
        retentionNotice: typeof data.retentionNotice === 'string' ? data.retentionNotice : '',
      });
    } catch {
      setServerStatus(null);
      setStatusError(
        'Cannot reach the backend server right now. Start the server (npm start) and try again.'
      );
    } finally {
      setCheckingStatus(false);
    }
  }, []);

  useEffect(() => {
    fetchServerStatus();
  }, [fetchServerStatus]);

  // Request device location discreetly
  const requestLocation = useCallback(() => {
    setLocationSkippedByUser(false);
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setLocationState({
        status: 'unsupported',
        message: 'Location access is not supported on this device or browser. You can still send your SOS without it.',
      });
      return;
    }

    const isLocalhost =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      window.location.hostname === '[::1]';

    if (window.isSecureContext === false && !isLocalhost) {
      setLocationState({
        status: 'unavailable',
        message: `Location requires HTTPS on non-localhost addresses. Open https://${window.location.hostname}:3443 (after running "npm run cert"), or type a landmark below.`,
      });
      return;
    }

    setLocationState({ status: 'requesting' });

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocationState({
          status: 'ready',
          data: {
            latitude: Number(position.coords.latitude.toFixed(6)),
            longitude: Number(position.coords.longitude.toFixed(6)),
            accuracy: Number.isFinite(position.coords.accuracy)
              ? Math.round(position.coords.accuracy)
              : null,
            capturedAt: formatLocalTimestamp(new Date(position.timestamp)),
          },
        });
        setTimestampText(formatLocalTimestamp());
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          setLocationState({
            status: 'denied',
            message:
              'Location permission was denied. Enable location access in your browser settings to include a map link, or continue sending without it.',
          });
        } else if (error.code === error.TIMEOUT) {
          setLocationState({
            status: 'timeout',
            message:
              'Location request timed out. You can retry or send your SOS right away without location.',
          });
        } else {
          setLocationState({
            status: 'unavailable',
            message:
              'Current location could not be determined right now. You can retry or send without location.',
          });
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 10_000,
        maximumAge: 15_000,
      }
    );
  }, []);

  useEffect(() => {
    if (activeTab === 'sos' && !locationRequestedRef.current) {
      locationRequestedRef.current = true;
      requestLocation();
    }
  }, [activeTab, requestLocation]);

  const clearEphemeralLocation = useCallback(() => {
    setLocationState({ status: 'idle' });
    setLocationSkippedByUser(true);
  }, []);

  // Contact CRUD
  const handleAddContact = useCallback(
    (name: string, e164: string, displayPhone: string) => {
      const id =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `c-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const next: EmergencyContact = {
        id,
        name,
        phone: e164,
        displayPhone,
        createdAt: new Date().toISOString(),
      };
      setContacts((prev) => [...prev, next]);
      setSelectedContactIds((prev) => [...prev, id]);
      showToast(`Saved ${name}`);
    },
    [showToast]
  );

  const handleUpdateContact = useCallback(
    (id: string, name: string, e164: string, displayPhone: string) => {
      setContacts((prev) =>
        prev.map((c) => (c.id === id ? { ...c, name, phone: e164, displayPhone } : c))
      );
      showToast(`Updated ${name}`);
    },
    [showToast]
  );

  const handleDeleteContact = useCallback(
    (id: string) => {
      setContacts((prev) => prev.filter((c) => c.id !== id));
      setSelectedContactIds((prev) => prev.filter((sid) => sid !== id));
      showToast('Contact removed');
    },
    [showToast]
  );

  const handleClearAllContacts = useCallback(() => {
    setContacts([]);
    setSelectedContactIds([]);
    clearAllContactsStorage();
    showToast('All saved contacts removed');
  }, [showToast]);

  const oneTimeValidation = useMemo(() => {
    if (!oneTimePhone.trim()) return null;
    return validatePhone(oneTimePhone, defaultCountry);
  }, [oneTimePhone, defaultCountry]);

  const { resolvedRecipients, duplicates } = useMemo(() => {
    const activeSaved =
      recipientScope === 'all'
        ? contacts
        : contacts.filter((c) => selectedContactIds.includes(c.id));

    const seen = new Map<string, string>();
    const list: ResolvedRecipient[] = [];
    const dups: DuplicateNotice[] = [];

    for (const c of activeSaved) {
      if (seen.has(c.phone)) {
        dups.push({
          label: c.name,
          phone: c.displayPhone,
          e164: c.phone,
          duplicateOf: seen.get(c.phone)!,
        });
        continue;
      }
      seen.set(c.phone, c.name);
      list.push({
        id: c.id,
        label: c.name,
        phone: c.phone,
        e164: c.phone,
        displayPhone: c.displayPhone,
        source: 'saved',
      });
    }

    if (oneTimeValidation?.valid) {
      if (seen.has(oneTimeValidation.e164)) {
        dups.push({
          label: 'One-time number',
          phone: oneTimeValidation.display,
          e164: oneTimeValidation.e164,
          duplicateOf: seen.get(oneTimeValidation.e164)!,
        });
      } else {
        seen.set(oneTimeValidation.e164, 'One-time number');
        list.push({
          id: 'one-time-recipient',
          label: 'One-time number',
          phone: oneTimeValidation.e164,
          e164: oneTimeValidation.e164,
          displayPhone: oneTimeValidation.display,
          source: 'one-time',
        });
      }
    }

    return { resolvedRecipients: list, duplicates: dups };
  }, [contacts, recipientScope, selectedContactIds, oneTimeValidation]);

  const activeLocation =
    locationState.status === 'ready' && !locationSkippedByUser ? locationState.data : null;

  const previewMessage = useMemo(
    () =>
      buildPreviewMessage({
        reason,
        otherDetail,
        timestampText,
        location: activeLocation,
        manualLocation,
      }),
    [reason, otherDetail, timestampText, activeLocation, manualLocation]
  );

  const smsStats = useMemo(() => estimateSmsSegments(previewMessage), [previewMessage]);
  const mapUrl = buildMapUrl(activeLocation);

  const oneTimeAlreadySaved = useMemo(() => {
    if (!oneTimeValidation?.valid) return null;
    return contacts.find((c) => c.phone === oneTimeValidation.e164) || null;
  }, [oneTimeValidation, contacts]);

  const handleSaveOneTimeAsContact = (e: React.FormEvent) => {
    e.preventDefault();
    if (!oneTimeValidation?.valid) return;
    if (oneTimeAlreadySaved) {
      setOneTimeSaveError(`Already saved as "${oneTimeAlreadySaved.name}".`);
      return;
    }
    const cleanName = sanitizeSingleLine(oneTimeSaveName, 60);
    if (!cleanName) {
      setOneTimeSaveError('Enter a name before saving.');
      return;
    }
    handleAddContact(cleanName, oneTimeValidation.e164, oneTimeValidation.display);
    setOneTimeSaveOpen(false);
    setOneTimeSaveName('');
    setOneTimeSaveError(null);
    setOneTimePhone('');
  };

  const hasInvalidOneTime = Boolean(oneTimePhone.trim()) && !oneTimeValidation?.valid;
  const sendDisabledReason = statusError
    ? 'Backend server is unreachable.'
    : hasInvalidOneTime
      ? 'Fix or clear the invalid one-time phone number.'
      : resolvedRecipients.length === 0
        ? contacts.length === 0
          ? 'Add a saved contact or enter a one-time phone number.'
          : 'Select at least one saved contact or enter a one-time number.'
        : null;

  const isDemo = serverStatus?.mode !== 'live';

  const handleDispatchSos = useCallback(async () => {
    if (resolvedRecipients.length === 0 || hasInvalidOneTime) return;
    setSending(true);
    setSendError(null);

    const freshTimestamp = formatLocalTimestamp();
    setTimestampText(freshTimestamp);

    try {
      const response = await fetch('/api/sos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reason,
          otherDetail: reason === 'Other' ? sanitizeSingleLine(otherDetail, 120) : '',
          defaultCountry,
          timestampText: freshTimestamp,
          location: activeLocation
            ? {
                latitude: activeLocation.latitude,
                longitude: activeLocation.longitude,
                accuracy: activeLocation.accuracy,
              }
            : null,
          manualLocation: activeLocation ? '' : sanitizeSingleLine(manualLocation, 120),
          recipients: resolvedRecipients.map((r) => ({
            id: r.id,
            label: r.label,
            phone: r.e164,
            source: r.source,
            defaultCountry,
          })),
        }),
      });

      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.ok) {
        throw new Error(
          data?.error || `Could not process SOS request (HTTP ${response.status}).`
        );
      }

      setDispatchResult({
        mode: data.mode === 'live' ? 'live' : 'demo',
        provider:
          data.provider === 'fast2sms' || data.provider === 'twilio'
            ? data.provider
            : null,
        reason: data.reason,
        locationIncluded: Boolean(data.locationIncluded),
        message: data.message,
        summary: data.summary,
        results: data.results,
        duplicatesSkipped: Array.isArray(data.duplicatesSkipped) ? data.duplicatesSkipped : [],
        completedAt: data.completedAt,
      });

      setOneTimePhone('');
      setOneTimeSaveOpen(false);
      setOneTimeSaveName('');
      if (data.mode === 'live' && data.summary?.failed === 0) {
        clearEphemeralLocation();
        setManualLocation('');
      }
    } catch (err) {
      setSendError(
        err instanceof Error
          ? err.message
          : 'Network error while reaching the server. No message was sent.'
      );
    } finally {
      setSending(false);
    }
  }, [
    resolvedRecipients,
    hasInvalidOneTime,
    reason,
    otherDetail,
    defaultCountry,
    activeLocation,
    manualLocation,
    clearEphemeralLocation,
  ]);

  const handleRetryFailed = useCallback(
    async (failedItems: DeliveryRecipientResult[]) => {
      if (!dispatchResult || failedItems.length === 0) return;
      setRetrying(true);
      setSendError(null);

      try {
        const response = await fetch('/api/sos', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            reason: dispatchResult.reason,
            otherDetail: dispatchResult.reason === 'Other' ? sanitizeSingleLine(otherDetail, 120) : '',
            defaultCountry,
            timestampText,
            location: activeLocation
              ? {
                  latitude: activeLocation.latitude,
                  longitude: activeLocation.longitude,
                  accuracy: activeLocation.accuracy,
                }
              : null,
            manualLocation: activeLocation ? '' : sanitizeSingleLine(manualLocation, 120),
            recipients: failedItems.map((r) => ({
              id: r.id,
              label: r.label,
              phone: r.e164,
              source: r.source,
              defaultCountry,
            })),
          }),
        });

        const data = await response.json().catch(() => null);
        if (!response.ok || !data?.ok) {
          throw new Error(data?.error || 'Retry failed. Please check the server connection.');
        }

        const retryById = new Map<string, DeliveryRecipientResult>(
          (data.results as DeliveryRecipientResult[]).map((r) => [r.id, r])
        );
        const merged = dispatchResult.results.map((item) => retryById.get(item.id) || item);

        setDispatchResult({
          ...dispatchResult,
          mode: data.mode === 'live' ? 'live' : 'demo',
          results: merged,
          summary: {
            total: merged.length,
            sent: merged.filter((r) => r.status === 'sent').length,
            failed: merged.filter((r) => r.status === 'failed').length,
            demo: merged.filter((r) => r.status === 'demo').length,
            duplicatesSkipped: dispatchResult.summary.duplicatesSkipped,
          },
          completedAt: data.completedAt,
        });
      } catch (err) {
        setSendError(err instanceof Error ? err.message : 'Retry failed.');
      } finally {
        setRetrying(false);
      }
    },
    [dispatchResult, otherDetail, defaultCountry, timestampText, activeLocation, manualLocation]
  );

  const handleClearSession = useCallback(() => {
    setDispatchResult(null);
    setSendError(null);
    setOneTimePhone('');
    setOneTimeSaveOpen(false);
    setOneTimeSaveName('');
    setOneTimeSaveError(null);
    setOtherDetail('');
    setLocationState({ status: 'idle' });
    setLocationSkippedByUser(false);
    setManualLocation('');
    setTimestampText(formatLocalTimestamp());
    locationRequestedRef.current = false;
    showToast('Session cleared');
  }, [showToast]);

  const toggleContactSelected = (id: string) => {
    setSelectedContactIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return (
    <div className="relative min-h-dvh flex flex-col text-ink">
      {/* Ambient 3D Pastel Light Orbs behind frosted glass */}
      <div className="ambient-scene" aria-hidden="true">
        <div className="ambient-grid" />
        <div className="ambient-orb ambient-orb-1" />
        <div className="ambient-orb ambient-orb-2" />
        <div className="ambient-orb ambient-orb-3" />
        <div className="ambient-orb ambient-orb-4" />
      </div>

      {/* Floating 3D Glass Top Bar */}
      <header className="sticky top-0 z-30 px-3 pt-3 sm:px-6 sm:pt-4">
        <div className="glass-bar mx-auto flex max-w-5xl items-center justify-between gap-3 rounded-2xl px-4 py-2.5 sm:px-5">
          <div className="flex items-center gap-3 min-w-0">
            <span className="icon-badge-3d flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500 to-red-700 text-white">
              <ShieldAlert className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold tracking-[-0.015em] text-ink sm:text-[15px]">
                Silent Emergency Communication
              </h1>
              <div className="mt-0.5 flex items-center gap-1.5">
                <span
                  className={[
                    'h-2 w-2 rounded-full shrink-0',
                    statusError
                      ? 'bg-sos'
                      : serverStatus?.mode === 'live'
                        ? 'bg-emerald-500'
                        : 'bg-amber-500',
                  ].join(' ')}
                  aria-hidden="true"
                />
                <p className="truncate text-[11px] font-medium text-ink-secondary">
                  {statusError
                    ? 'Server offline'
                    : serverStatus?.mode === 'live'
                      ? serverStatus.provider === 'fast2sms'
                        ? 'Fast2SMS ready'
                        : 'Twilio SMS ready'
                      : 'Demo Mode · No real SMS sent'}
                </p>
              </div>
            </div>
          </div>

          {/* Desktop 3D Glass Pill Nav */}
          <nav
            aria-label="Primary navigation"
            className="hidden sm:flex items-center gap-1 rounded-xl glass-well p-1"
          >
            {(
              [
                { id: 'sos', label: 'SOS', icon: ShieldAlert },
                {
                  id: 'contacts',
                  label: contacts.length > 0 ? `Contacts (${contacts.length})` : 'Contacts',
                  icon: Users,
                },
                { id: 'guide', label: 'Setup & Privacy', icon: Info },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={[
                    'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all',
                    active
                      ? 'glass-chip text-ink'
                      : 'text-ink-secondary hover:text-ink',
                  ].join(' ')}
                >
                  <Icon
                    className={`h-3.5 w-3.5 ${active && item.id === 'sos' ? 'text-sos' : ''}`}
                    aria-hidden="true"
                  />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 mx-auto w-full max-w-5xl flex-1 px-3 py-5 pb-28 sm:px-6 sm:py-7 sm:pb-12">
        {/* Status Strip */}
        {statusError ? (
          <div
            role="status"
            className="glass-panel mb-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border-rose-200/80 bg-rose-50/75 px-4 py-3 text-xs text-sos"
          >
            <span className="flex items-center gap-2 font-medium">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{statusError}</span>
            </span>
            <button
              type="button"
              onClick={fetchServerStatus}
              className="glass-btn-secondary rounded-xl px-3 py-1 font-semibold text-ink shrink-0"
            >
              Retry
            </button>
          </div>
        ) : serverStatus && serverStatus.mode === 'demo' && activeTab === 'sos' ? (
          <div
            role="status"
            className="glass-panel mb-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border-amber-200/80 bg-amber-50/75 px-4 py-3 text-xs"
          >
            <span className="flex items-center gap-2 text-ink-secondary">
              <Info className="h-4 w-4 shrink-0 text-warn" aria-hidden="true" />
              <span>
                <strong className="font-semibold text-warn">Demo Mode:</strong> No SMS provider is
                configured. Alerts will preview without sending real messages.
              </span>
            </span>
            <button
              type="button"
              onClick={() => setActiveTab('guide')}
              className="glass-btn-secondary rounded-xl px-3 py-1 font-semibold text-ink shrink-0"
            >
              Setup guide
            </button>
          </div>
        ) : null}

        {/* Inline Toast */}
        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            className="glass-chip mb-4 inline-flex items-center gap-2 rounded-full border-emerald-200 bg-emerald-50/90 px-3.5 py-1.5 text-xs font-semibold text-ok"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            {toastMessage}
          </div>
        )}

        {activeTab === 'sos' && (
          <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
            {/* LEFT COLUMN: Prepare SOS */}
            <div className="space-y-5 lg:col-span-7">
              {/* 1. Emergency Reason */}
              <section className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="icon-badge-3d flex h-7 w-7 items-center justify-center rounded-xl bg-gradient-to-br from-rose-100 to-white text-xs font-bold text-sos">
                      1
                    </span>
                    <h2 className="text-[15px] font-bold tracking-[-0.01em] text-ink">
                      Emergency reason
                    </h2>
                  </div>
                  <span className="glass-chip rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                    Required
                  </span>
                </div>

                <div
                  role="radiogroup"
                  aria-label="Emergency reason"
                  className="grid grid-cols-2 gap-3 sm:grid-cols-3"
                >
                  {EMERGENCY_REASONS.map((option) => {
                    const meta = REASON_META[option];
                    const Icon = meta.icon;
                    const selected = reason === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setReason(option)}
                        className={[
                          'group flex flex-col items-start gap-2.5 rounded-2xl p-3.5 text-left min-h-[90px]',
                          selected ? 'reason-tile reason-tile-selected' : 'reason-tile',
                        ].join(' ')}
                      >
                        <span
                          className={[
                            'icon-badge-3d flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br transition-transform group-hover:scale-105',
                            selected ? meta.selectedBadgeClass : meta.badgeClass,
                          ].join(' ')}
                        >
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="text-xs font-bold leading-tight text-ink">
                          {option}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {reason === 'Other' && (
                  <div className="pt-1">
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="other-detail" className="text-xs font-semibold text-ink-secondary">
                        Short description (optional)
                      </label>
                      <span className="text-[11px] font-medium text-ink-muted tabular-nums">
                        {otherDetail.length}/120
                      </span>
                    </div>
                    <input
                      id="other-detail"
                      type="text"
                      maxLength={120}
                      value={otherDetail}
                      onChange={(e) => setOtherDetail(e.target.value)}
                      placeholder="e.g. Locked in stairwell on 3rd floor"
                      className="glass-input w-full rounded-2xl px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted"
                    />
                  </div>
                )}
              </section>

              {/* 2. Recipients */}
              <section className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="icon-badge-3d flex h-7 w-7 items-center justify-center rounded-xl bg-gradient-to-br from-sky-100 to-white text-xs font-bold text-sky-700">
                      2
                    </span>
                    <h2 className="text-[15px] font-bold tracking-[-0.01em] text-ink">
                      Recipients
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('contacts')}
                    className="glass-btn-secondary rounded-xl px-3 py-1.5 text-xs font-semibold text-ink-secondary hover:text-ink"
                  >
                    Manage contacts
                  </button>
                </div>

                {/* Saved Contacts Selection */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-ink-secondary">
                      Saved contacts ({contacts.length})
                    </span>
                    {contacts.length > 0 && (
                      <div className="glass-well inline-flex rounded-xl p-0.5 text-[11px] font-semibold">
                        <button
                          type="button"
                          onClick={() => setRecipientScope('all')}
                          className={[
                            'rounded-lg px-3 py-1 transition-all',
                            recipientScope === 'all'
                              ? 'glass-chip text-ink'
                              : 'text-ink-secondary hover:text-ink',
                          ].join(' ')}
                        >
                          All saved
                        </button>
                        <button
                          type="button"
                          onClick={() => setRecipientScope('selected')}
                          className={[
                            'rounded-lg px-3 py-1 transition-all',
                            recipientScope === 'selected'
                              ? 'glass-chip text-ink'
                              : 'text-ink-secondary hover:text-ink',
                          ].join(' ')}
                        >
                          Choose specific
                        </button>
                      </div>
                    )}
                  </div>

                  {contacts.length === 0 ? (
                    <div className="glass-well rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                      <p className="text-xs text-ink-secondary">
                        No saved contacts yet. Add contacts, or use a one-time number below.
                      </p>
                      <button
                        type="button"
                        onClick={() => setActiveTab('contacts')}
                        className="glass-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-ink"
                      >
                        <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                        Add contact
                      </button>
                    </div>
                  ) : recipientScope === 'all' ? (
                    <div className="flex flex-wrap gap-2">
                      {contacts.map((c) => (
                        <span
                          key={c.id}
                          className="glass-chip inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs text-ink"
                        >
                          <Check className="h-3 w-3 text-ok" aria-hidden="true" />
                          <span className="font-semibold">{c.name}</span>
                          <span className="text-ink-muted tabular-nums hidden sm:inline">
                            {c.displayPhone}
                          </span>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex items-center gap-3 text-[11px] font-medium text-ink-muted px-1">
                        <button
                          type="button"
                          onClick={() => setSelectedContactIds(contacts.map((c) => c.id))}
                          className="hover:text-ink underline underline-offset-2"
                        >
                          Select all
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedContactIds([])}
                          className="hover:text-ink underline underline-offset-2"
                        >
                          Clear selection
                        </button>
                      </div>
                      <ul className="glass-well divide-y divide-white/80 rounded-2xl overflow-hidden">
                        {contacts.map((c) => {
                          const checked = selectedContactIds.includes(c.id);
                          return (
                            <li key={c.id}>
                              <label className="flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-white/45 transition-colors">
                                <span className="flex items-center gap-2.5 min-w-0">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleContactSelected(c.id)}
                                    className="h-4 w-4 rounded border-line accent-focus"
                                  />
                                  <span className="truncate text-sm font-semibold text-ink">
                                    {c.name}
                                  </span>
                                </span>
                                <span className="shrink-0 text-xs text-ink-secondary tabular-nums">
                                  {c.displayPhone}
                                </span>
                              </label>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </div>

                {/* One-time recipient */}
                <div className="border-t border-white/80 pt-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label htmlFor="one-time-phone" className="text-xs font-semibold text-ink-secondary">
                      One-time recipient (optional, not saved)
                    </label>
                    <select
                      aria-label="Default country code"
                      value={defaultCountry}
                      onChange={(e) => setDefaultCountry(e.target.value as CountryCode)}
                      className="glass-input rounded-xl px-2.5 py-1 text-[11px] font-semibold text-ink"
                    >
                      {COUNTRY_OPTIONS.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.code} {c.dial}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      id="one-time-phone"
                      type="tel"
                      inputMode="tel"
                      value={oneTimePhone}
                      onChange={(e) => {
                        setOneTimePhone(e.target.value);
                        setOneTimeSaveError(null);
                      }}
                      placeholder="Enter phone number (e.g. +91 98765 43210)"
                      className={[
                        'glass-input w-full rounded-2xl px-3.5 py-2.5 text-sm text-ink tabular-nums placeholder:text-ink-muted',
                        hasInvalidOneTime ? '!border-sos/70' : '',
                      ].join(' ')}
                    />
                    {oneTimePhone && (
                      <button
                        type="button"
                        onClick={() => {
                          setOneTimePhone('');
                          setOneTimeSaveOpen(false);
                          setOneTimeSaveError(null);
                        }}
                        aria-label="Clear one-time number"
                        className="glass-btn-secondary shrink-0 rounded-2xl p-2.5 text-ink-secondary hover:text-ink"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>

                  {hasInvalidOneTime && (
                    <p role="alert" className="text-xs font-medium text-sos flex items-center gap-1.5">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {oneTimeValidation && !oneTimeValidation.valid
                        ? oneTimeValidation.error
                        : 'Invalid phone number.'}
                    </p>
                  )}

                  {oneTimeValidation?.valid && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      {duplicates.some((d) => d.e164 === oneTimeValidation.e164) ? (
                        <span className="text-warn font-semibold">
                          Already included via{' '}
                          {duplicates.find((d) => d.e164 === oneTimeValidation.e164)?.duplicateOf}{' '}
                          — duplicate skipped automatically.
                        </span>
                      ) : (
                        <span className="text-ok font-semibold tabular-nums">
                          Ready: {oneTimeValidation.display} (one-time only)
                        </span>
                      )}

                      {!oneTimeAlreadySaved && !oneTimeSaveOpen && (
                        <button
                          type="button"
                          onClick={() => {
                            setOneTimeSaveOpen(true);
                            setOneTimeSaveError(null);
                          }}
                          className="font-semibold text-ink-secondary underline underline-offset-2 hover:text-ink"
                        >
                          Save as contact
                        </button>
                      )}
                    </div>
                  )}

                  {oneTimeSaveOpen && oneTimeValidation?.valid && (
                    <form
                      onSubmit={handleSaveOneTimeAsContact}
                      className="glass-well rounded-2xl p-3.5 space-y-2.5"
                    >
                      <p className="text-xs font-semibold text-ink">
                        Save {oneTimeValidation.display} to your contacts
                      </p>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          type="text"
                          value={oneTimeSaveName}
                          onChange={(e) => {
                            setOneTimeSaveName(e.target.value);
                            setOneTimeSaveError(null);
                          }}
                          maxLength={60}
                          placeholder="Contact name"
                          className="glass-input flex-1 rounded-xl px-3 py-1.5 text-xs text-ink"
                        />
                        <div className="flex gap-2">
                          <button
                            type="submit"
                            className="glass-btn-dark rounded-xl px-3.5 py-1.5 text-xs font-semibold"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOneTimeSaveOpen(false);
                              setOneTimeSaveName('');
                              setOneTimeSaveError(null);
                            }}
                            className="glass-btn-secondary rounded-xl px-3 py-1.5 text-xs font-medium text-ink-secondary"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                      {oneTimeSaveError && (
                        <p className="text-[11px] font-medium text-sos">{oneTimeSaveError}</p>
                      )}
                    </form>
                  )}
                </div>
              </section>

              {/* 3. Current Location */}
              <section className="glass-panel rounded-3xl p-5 sm:p-6 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="icon-badge-3d flex h-7 w-7 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-100 to-white text-xs font-bold text-ok">
                      3
                    </span>
                    <h2 className="text-[15px] font-bold tracking-[-0.01em] text-ink">
                      Current location
                    </h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={requestLocation}
                      disabled={locationState.status === 'requesting'}
                      className="glass-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-ink-secondary hover:text-ink disabled:opacity-60"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${locationState.status === 'requesting' ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      {locationState.status === 'ready' ? 'Refresh' : 'Retry location'}
                    </button>
                    {activeLocation && (
                      <button
                        type="button"
                        onClick={() => setLocationSkippedByUser(true)}
                        className="glass-btn-secondary rounded-xl px-3 py-1.5 text-xs font-semibold text-ink-secondary hover:text-ink"
                      >
                        Exclude
                      </button>
                    )}
                  </div>
                </div>

                {locationState.status === 'requesting' ? (
                  <div className="glass-well flex items-center gap-2.5 rounded-2xl px-4 py-3 text-xs text-ink-secondary">
                    <Loader2 className="h-4 w-4 animate-spin shrink-0 text-sky-600" aria-hidden="true" />
                    <span>Requesting device location… You can still prepare or send without waiting.</span>
                  </div>
                ) : activeLocation && mapUrl ? (
                  <div className="rounded-2xl border border-emerald-200/90 bg-gradient-to-br from-emerald-50/90 to-teal-50/65 px-4 py-3.5 space-y-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-ok">
                        <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                        Location attached
                        {activeLocation.accuracy != null && (
                          <span className="font-medium text-ink-secondary tabular-nums">
                            (±{activeLocation.accuracy}m accuracy)
                          </span>
                        )}
                      </span>
                      <a
                        href={mapUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="glass-chip inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold text-ink"
                      >
                        Open map
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    </div>
                    <p className="font-mono text-xs font-medium text-ink tabular-nums">
                      {activeLocation.latitude.toFixed(6)}, {activeLocation.longitude.toFixed(6)}
                    </p>
                    <p className="text-[11px] text-ink-muted">
                      Held in temporary memory only and cleared after sending. Not sent to any map tile server.
                    </p>
                  </div>
                ) : locationSkippedByUser ? (
                  <div className="glass-well flex items-center justify-between gap-2 rounded-2xl px-4 py-3 text-xs text-ink-secondary">
                    <span className="flex items-center gap-2">
                      <MapPinOff className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
                      Location excluded. Your SOS can still be sent without it.
                    </span>
                    {locationState.status === 'ready' && (
                      <button
                        type="button"
                        onClick={() => setLocationSkippedByUser(false)}
                        className="font-semibold text-ink underline underline-offset-2 shrink-0"
                      >
                        Include again
                      </button>
                    )}
                  </div>
                ) : locationState.status === 'denied' ||
                  locationState.status === 'unavailable' ||
                  locationState.status === 'timeout' ||
                  locationState.status === 'unsupported' ? (
                  <div className="rounded-2xl border border-amber-200/90 bg-gradient-to-br from-amber-50/90 to-orange-50/60 px-4 py-3 text-xs space-y-1">
                    <p className="font-bold text-warn flex items-center gap-1.5">
                      <MapPinOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      Location unavailable — you can still send your SOS
                    </p>
                    <p className="text-ink-secondary leading-relaxed">{locationState.message}</p>
                  </div>
                ) : (
                  <div className="glass-well rounded-2xl px-4 py-3 text-xs text-ink-secondary flex items-center gap-2">
                    <MapPinOff className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
                    Location not attached yet. Tap “Retry location” to include a map link, or send without it.
                  </div>
                )}

                {!activeLocation && (
                  <div className="pt-1 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="manual-location" className="text-xs font-semibold text-ink-secondary">
                        Manual location / landmark (optional)
                      </label>
                      <span className="text-[11px] font-medium text-ink-muted tabular-nums">
                        {manualLocation.length}/120
                      </span>
                    </div>
                    <input
                      id="manual-location"
                      type="text"
                      maxLength={120}
                      value={manualLocation}
                      onChange={(e) => setManualLocation(e.target.value)}
                      placeholder="e.g. Near Central Bus Stand, 2nd floor"
                      className="glass-input w-full rounded-2xl px-3.5 py-2.5 text-xs text-ink placeholder:text-ink-muted"
                    />
                  </div>
                )}
              </section>
            </div>

            {/* RIGHT COLUMN: Live 3D Glass Preview + Hero Hold Button OR Delivery Results */}
            <div className="space-y-4 lg:col-span-5 lg:sticky lg:top-24">
              {dispatchResult ? (
                <DeliveryStatusPanel
                  result={dispatchResult}
                  retrying={retrying}
                  onRetryFailed={handleRetryFailed}
                  onStartNew={handleClearSession}
                  onOpenSetup={() => setActiveTab('guide')}
                />
              ) : (
                <section className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[15px] font-bold tracking-[-0.01em] text-ink">
                      Preview &amp; send
                    </h2>
                    <button
                      type="button"
                      onClick={handleClearSession}
                      title="Clear draft and location from memory"
                      className="glass-btn-secondary inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-[11px] font-semibold text-ink-muted hover:text-ink"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                      Clear
                    </button>
                  </div>

                  {/* Recipient chips */}
                  <div className="space-y-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                      Sending to ({resolvedRecipients.length})
                    </p>
                    {resolvedRecipients.length === 0 ? (
                      <p className="glass-well rounded-2xl px-3.5 py-2.5 text-xs text-ink-muted">
                        No recipients selected yet.
                      </p>
                    ) : (
                      <ul className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                        {resolvedRecipients.map((r) => (
                          <li
                            key={r.id}
                            className="glass-chip flex items-center justify-between gap-2 rounded-2xl px-3 py-2 text-xs"
                          >
                            <span className="truncate font-semibold text-ink flex items-center gap-1.5">
                              {r.label}
                              <span className="rounded-full bg-subtle px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-ink-secondary">
                                {r.source === 'one-time' ? 'One-time' : 'Saved'}
                              </span>
                            </span>
                            <span className="shrink-0 text-ink-secondary tabular-nums">
                              {r.displayPhone}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}

                    {duplicates.length > 0 && (
                      <p className="text-[11px] font-medium text-warn">
                        {duplicates.length} duplicate{' '}
                        {duplicates.length === 1 ? 'number' : 'numbers'} skipped so nobody receives
                        the alert twice.
                      </p>
                    )}
                  </div>

                  {/* Message preview */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold uppercase tracking-wider text-ink-muted">
                        Message preview
                      </span>
                      <span className="font-medium text-ink-muted tabular-nums">
                        {smsStats.length} chars · {smsStats.segments} SMS
                      </span>
                    </div>
                    <pre className="glass-well whitespace-pre-wrap break-words rounded-2xl p-3.5 font-mono text-xs leading-relaxed text-ink">
                      {previewMessage}
                    </pre>
                  </div>

                  {sendError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50/90 px-3.5 py-2.5 text-xs font-medium text-sos"
                    >
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{sendError}</span>
                    </div>
                  )}

                  {/* 3D Hold-to-send SOS Control */}
                  <HoldToSendButton
                    disabled={Boolean(sendDisabledReason)}
                    sending={sending}
                    isDemo={isDemo}
                    confirmMode={confirmMode}
                    onConfirmModeChange={setConfirmMode}
                    onTrigger={handleDispatchSos}
                    recipientCount={resolvedRecipients.length}
                    disabledReason={sendDisabledReason}
                  />

                  {/* Direct native SMS app option */}
                  {resolvedRecipients.length > 0 && !hasInvalidOneTime && (
                    <div className="pt-3 border-t border-white/80 space-y-1.5">
                      <a
                        href={buildSmsHref(
                          resolvedRecipients.map((r) => r.e164),
                          previewMessage
                        )}
                        className={[
                          'w-full inline-flex items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-semibold',
                          isDemo ? 'glass-btn-dark' : 'glass-btn-secondary text-ink',
                        ].join(' ')}
                      >
                        <MessageSquare className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>
                          Send via Messages app ({resolvedRecipients.length}{' '}
                          {resolvedRecipients.length === 1 ? 'number' : 'numbers'})
                        </span>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-75" aria-hidden="true" />
                      </a>
                      <p className="text-[11px] text-ink-muted leading-snug">
                        {isDemo
                          ? 'No SMS provider key is configured yet. Opens your device’s SMS app pre-filled with the added number(s) and message.'
                          : 'Fallback: opens your device’s SMS app pre-filled with the same message.'}
                      </p>
                    </div>
                  )}
                </section>
              )}

              {/* Subtle Emergency Services Reminder */}
              <p className="px-2 text-[11px] leading-relaxed text-ink-muted">
                If safe to do so, also contact local emergency services (e.g. <strong>112</strong>,{' '}
                <strong>911</strong>, or <strong>999</strong>). Quiet interface — plays no alarm
                sounds.
              </p>
            </div>
          </div>
        )}

        {activeTab === 'contacts' && (
          <div className="mx-auto max-w-2xl">
            <ContactsView
              contacts={contacts}
              defaultCountry={defaultCountry}
              onDefaultCountryChange={setDefaultCountry}
              onAddContact={handleAddContact}
              onUpdateContact={handleUpdateContact}
              onDeleteContact={handleDeleteContact}
              onClearAllContacts={handleClearAllContacts}
              onGoToSos={() => setActiveTab('sos')}
            />
          </div>
        )}

        {activeTab === 'guide' && (
          <div className="mx-auto max-w-2xl">
            <SetupGuideView
              serverStatus={serverStatus}
              statusError={statusError}
              checkingStatus={checkingStatus}
              onRefreshStatus={fetchServerStatus}
            />
          </div>
        )}
      </main>

      {/* Floating 3D Glass Mobile Bottom Dock */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-3 bottom-3 z-30 sm:hidden pb-safe pointer-events-none"
      >
        <div className="glass-bar pointer-events-auto mx-auto grid max-w-md grid-cols-3 gap-1 rounded-2xl p-1.5">
          {(
            [
              { id: 'sos', label: 'SOS', icon: ShieldAlert },
              {
                id: 'contacts',
                label: contacts.length > 0 ? `Contacts (${contacts.length})` : 'Contacts',
                icon: Users,
              },
              { id: 'guide', label: 'Setup', icon: Info },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={[
                  'flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-semibold transition-all',
                  active
                    ? 'glass-chip text-ink'
                    : 'text-ink-muted hover:text-ink-secondary',
                ].join(' ')}
              >
                <Icon
                  className={`h-5 w-5 ${active && item.id === 'sos' ? 'text-sos' : ''}`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
