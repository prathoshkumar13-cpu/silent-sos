import {
  CheckCircle2,
  ExternalLink,
  Lock,
  PhoneCall,
  RefreshCw,
  Server,
  Shield,
  Terminal,
  AlertTriangle,
} from 'lucide-react';
import type { ServerStatus } from '../types';

interface SetupGuideViewProps {
  serverStatus: ServerStatus | null;
  statusError: string | null;
  checkingStatus: boolean;
  onRefreshStatus: () => void;
}

export function SetupGuideView({
  serverStatus,
  statusError,
  checkingStatus,
  onRefreshStatus,
}: SetupGuideViewProps) {
  const activeProviderLabel =
    serverStatus?.provider === 'fast2sms'
      ? 'Fast2SMS (India +91)'
      : serverStatus?.provider === 'twilio'
        ? 'Twilio'
        : 'SMS provider';

  return (
    <div className="space-y-6">
      <div className="px-1">
        <h2 className="text-xl font-bold tracking-tight text-ink">
          Setup, SMS delivery &amp; privacy
        </h2>
        <p className="mt-1 text-sm text-ink-secondary">
          Configure real SMS delivery, check server status, and review how your data is handled.
        </p>
      </div>

      {/* Emergency Services Notice */}
      <div className="glass-panel rounded-3xl border-rose-200/80 bg-gradient-to-br from-rose-50/85 to-white/75 p-5 flex items-start gap-3.5">
        <span className="icon-badge-3d flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-100 to-red-200/80 text-sos">
          <PhoneCall className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-ink">
            Always contact local emergency services when needed
          </h3>
          <p className="text-xs text-ink-secondary leading-relaxed">
            This app supplements personal communication and does not replace official emergency
            dispatch. If you are in immediate danger and can do so safely, contact your local
            emergency number (such as <strong>112</strong>, <strong>911</strong>, or{' '}
            <strong>999</strong>) directly.
          </p>
        </div>
      </div>

      {/* Live Backend Status */}
      <section className="glass-panel rounded-3xl p-5 sm:p-6 space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-ink flex items-center gap-2.5">
            <span className="icon-badge-3d flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-sky-50 to-blue-100 text-sky-700">
              <Server className="h-4 w-4" aria-hidden="true" />
            </span>
            Server messaging status
          </h3>
          <button
            type="button"
            onClick={onRefreshStatus}
            disabled={checkingStatus}
            className="glass-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-ink-secondary hover:text-ink disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${checkingStatus ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh
          </button>
        </div>

        {statusError ? (
          <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-sos-soft/90 p-3.5 text-xs text-sos">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-semibold">Backend server unreachable</p>
              <p className="mt-0.5">{statusError}</p>
            </div>
          </div>
        ) : serverStatus?.mode === 'live' ? (
          <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-ok-soft/90 p-3.5 text-xs text-ok">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="font-semibold text-ink">
                Live SMS delivery active ({activeProviderLabel})
              </p>
              <p className="text-ink-secondary">
                Credentials are loaded on the server.
                {serverStatus.senderLabel ? ` Route: ${serverStatus.senderLabel}.` : ''}
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-2 rounded-2xl border border-amber-200 bg-warn-soft/90 p-3.5 text-xs">
            <p className="font-semibold text-warn">
              Demo Mode active — real SMS messages are NOT sent
            </p>
            <p className="text-ink-secondary leading-relaxed">
              {serverStatus?.forceDemo
                ? 'FORCE_DEMO_MODE is enabled in your server environment.'
                : 'Add your Fast2SMS API key (recommended for India +91) or Twilio credentials in .env, then click Refresh above.'}
            </p>
            {serverStatus && serverStatus.missing.length > 0 && (
              <div className="pt-1">
                <p className="font-semibold text-ink">Missing environment variables:</p>
                <ul className="mt-1 list-disc list-inside space-y-0.5 font-mono text-[11px] text-ink-secondary">
                  {serverStatus.missing.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Fast2SMS Setup Guide */}
      <section className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-ink flex items-center gap-2.5">
            <span className="icon-badge-3d flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-50 to-violet-100 text-indigo-700">
              <Terminal className="h-4 w-4" aria-hidden="true" />
            </span>
            Option 1: Fast2SMS (Lowest cost for India +91)
          </h3>
          <a
            href="https://www.fast2sms.com"
            target="_blank"
            rel="noreferrer"
            className="glass-btn-secondary inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold text-ink"
          >
            Open Fast2SMS
            <ExternalLink className="h-3 w-3 text-ink-muted" aria-hidden="true" />
          </a>
        </div>

        <ol className="space-y-2.5 text-xs text-ink-secondary list-decimal list-inside leading-relaxed">
          <li>
            Sign up and recharge your wallet inside the official Fast2SMS dashboard (minimum{' '}
            <strong>₹100 + 18% GST ≈ ₹118</strong> to unlock API access; payments happen on
            Fast2SMS directly).
          </li>
          <li>
            Go to <strong>Dev API</strong> inside Fast2SMS and copy your <strong>API Key</strong>.
          </li>
          <li>
            Open <code className="glass-chip rounded-md px-1.5 py-0.5 font-mono text-[11px] text-ink">.env</code>{' '}
            in the project root and paste your key:
          </li>
        </ol>

        <pre className="glass-well overflow-x-auto rounded-2xl p-3.5 font-mono text-[11px] leading-relaxed text-ink">
{`SMS_PROVIDER=fast2sms
FAST2SMS_API_KEY=your_fast2sms_api_key_here
FAST2SMS_ROUTE=q`}
        </pre>

        <p className="text-xs text-ink-secondary leading-relaxed">
          Save <code className="glass-chip rounded-md px-1.5 py-0.5 font-mono text-[11px] text-ink">.env</code>{' '}
          and click <strong>Refresh</strong> above — the server reloads automatically and switches
          to <strong>Fast2SMS ready</strong>. Uses Quick SMS (<code className="font-mono text-[11px]">route=q</code>),
          so no DLT registration is required.
        </p>

        <p className="text-[11px] text-ink-muted border-t border-white/75 pt-2.5">
          Note: Fast2SMS Quick SMS only delivers to Indian (<strong>+91</strong>) 10-digit mobile
          numbers.
        </p>
      </section>

      {/* Twilio Setup Guide */}
      <section className="glass-panel rounded-3xl p-5 sm:p-6 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-ink">
            Option 2: Twilio (International &amp; India)
          </h3>
          <a
            href="https://console.twilio.com"
            target="_blank"
            rel="noreferrer"
            className="glass-btn-secondary inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold text-ink"
          >
            Open Twilio Console
            <ExternalLink className="h-3 w-3 text-ink-muted" aria-hidden="true" />
          </a>
        </div>

        <pre className="glass-well overflow-x-auto rounded-2xl p-3.5 font-mono text-[11px] leading-relaxed text-ink">
{`SMS_PROVIDER=twilio
TWILIO_ACCOUNT_SID=ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
TWILIO_AUTH_TOKEN=your_auth_token_here
TWILIO_FROM_NUMBER=+15551234567`}
        </pre>

        <p className="text-[11px] text-ink-muted flex items-start gap-1.5">
          <Lock className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
          All API keys and tokens stay strictly on the Node.js backend and are never sent to the
          browser.
        </p>
      </section>

      {/* Privacy & Data Retention */}
      <section className="glass-panel rounded-3xl p-5 sm:p-6 space-y-3.5">
        <h3 className="text-sm font-bold text-ink flex items-center gap-2.5">
          <span className="icon-badge-3d flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-50 to-teal-100 text-ok">
            <Shield className="h-4 w-4" aria-hidden="true" />
          </span>
          Privacy &amp; data retention
        </h3>
        <ul className="space-y-2.5 text-xs text-ink-secondary leading-relaxed">
          <li className="flex gap-2.5">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-ok" />
            <span>
              <strong>Saved contacts:</strong> Stored only in this browser’s{' '}
              <code className="font-mono text-[11px] text-ink">localStorage</code>. You can edit or
              delete them at any time.
            </span>
          </li>
          <li className="flex gap-2.5">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-ok" />
            <span>
              <strong>One-time recipients:</strong> Never saved unless you explicitly choose to add
              them to your saved contacts.
            </span>
          </li>
          <li className="flex gap-2.5">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-ok" />
            <span>
              <strong>Location data:</strong> Requested only when you prepare an SOS, held strictly
              in temporary memory while preparing and sending, cleared on completion, and never
              stored on disk or in server logs. Coordinates are not sent to any map tile server.
            </span>
          </li>
        </ul>
      </section>
    </div>
  );
}
