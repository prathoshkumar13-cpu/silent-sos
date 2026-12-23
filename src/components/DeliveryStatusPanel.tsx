import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Info,
  MessageSquare,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import type { DeliveryRecipientResult, SosDispatchResult } from '../types';
import { buildSmsHref } from '../lib/sos';

interface DeliveryStatusPanelProps {
  result: SosDispatchResult;
  retrying: boolean;
  onRetryFailed: (failed: DeliveryRecipientResult[]) => void;
  onStartNew: () => void;
  onOpenSetup: () => void;
}

export function DeliveryStatusPanel({
  result,
  retrying,
  onRetryFailed,
  onStartNew,
  onOpenSetup,
}: DeliveryStatusPanelProps) {
  const isDemo = result.mode === 'demo';
  const failedItems = result.results.filter((r) => r.status === 'failed');
  const smsFallbackTargets = isDemo ? result.results : failedItems;

  return (
    <section
      aria-label="Delivery status"
      className="glass-panel rounded-3xl overflow-hidden"
    >
      {/* Top Status Banner */}
      <div
        className={[
          'px-5 py-4 border-b border-white/80 flex items-start gap-3',
          isDemo
            ? 'bg-gradient-to-br from-amber-50/90 to-orange-50/75'
            : failedItems.length === 0
              ? 'bg-gradient-to-br from-emerald-50/90 to-teal-50/75'
              : 'bg-gradient-to-br from-rose-50/90 to-red-50/75',
        ].join(' ')}
      >
        <span
          className={[
            'icon-badge-3d flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl',
            isDemo
              ? 'bg-white text-warn'
              : failedItems.length === 0
                ? 'bg-white text-ok'
                : 'bg-white text-sos',
          ].join(' ')}
        >
          {isDemo ? (
            <Info className="h-5 w-5" aria-hidden="true" />
          ) : failedItems.length === 0 ? (
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          ) : (
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          )}
        </span>

        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-bold text-ink">
            {isDemo
              ? 'Demo preview completed — no real SMS was sent'
              : failedItems.length === 0
                ? `SOS submitted to ${result.summary.sent} ${result.summary.sent === 1 ? 'recipient' : 'recipients'}`
                : result.summary.sent > 0
                  ? `Partial delivery: ${result.summary.sent} sent, ${result.summary.failed} failed`
                  : `Could not send to ${result.summary.failed} ${result.summary.failed === 1 ? 'recipient' : 'recipients'}`}
          </h3>
          <p className="mt-1 text-xs text-ink-secondary leading-relaxed">
            {isDemo
              ? 'No SMS provider is configured on the server, so this was simulated honestly. Add your Fast2SMS or Twilio key in Setup & Privacy to send real messages, or open the draft in your phone’s Messages app below.'
              : failedItems.length === 0
                ? 'Your messaging provider accepted the alert for every recipient below. Location data is no longer retained.'
                : 'Check the individual errors below. You can retry failed recipients or use your phone’s Messages app directly.'}
          </p>
        </div>
      </div>

      {/* Summary Counts */}
      <div className="grid grid-cols-3 divide-x divide-white/80 border-b border-white/80 bg-white/45 text-center">
        <div className="py-3">
          <p className="text-base font-bold text-ink tabular-nums">
            {isDemo ? result.summary.demo : result.summary.sent}
          </p>
          <p className="text-[11px] font-medium text-ink-muted">
            {isDemo ? 'Simulated' : 'Accepted'}
          </p>
        </div>
        <div className="py-3">
          <p className="text-base font-bold text-ink tabular-nums">{result.summary.failed}</p>
          <p className="text-[11px] font-medium text-ink-muted">Failed</p>
        </div>
        <div className="py-3">
          <p className="text-base font-bold text-ink tabular-nums">
            {result.summary.duplicatesSkipped}
          </p>
          <p className="text-[11px] font-medium text-ink-muted">Skipped</p>
        </div>
      </div>

      {/* Per-recipient results */}
      <ul className="divide-y divide-white/75">
        {result.results.map((item) => (
          <li key={item.id} className="px-5 py-3.5 space-y-2">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-ink truncate">{item.label}</span>
                  <span className="glass-chip rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-ink-secondary">
                    {item.source === 'one-time' ? 'One-time' : 'Saved'}
                  </span>
                </div>
                <p className="text-xs text-ink-secondary tabular-nums mt-0.5">{item.phone}</p>
              </div>

              <span
                className={[
                  'inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold',
                  item.status === 'sent'
                    ? 'border-emerald-200 bg-ok-soft text-ok'
                    : item.status === 'demo'
                      ? 'border-amber-200 bg-warn-soft text-warn'
                      : 'border-rose-200 bg-sos-soft text-sos',
                ].join(' ')}
              >
                {item.status === 'sent' ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Sent ({item.providerStatus})
                  </>
                ) : item.status === 'demo' ? (
                  <>
                    <Info className="h-3.5 w-3.5" aria-hidden="true" />
                    Demo only
                  </>
                ) : (
                  <>
                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    Failed
                  </>
                )}
              </span>
            </div>

            {item.error && (
              <p className="rounded-2xl border border-rose-200/80 bg-rose-50/90 px-3 py-2 text-xs text-sos">
                {item.error}
              </p>
            )}
            {item.status === 'demo' && (
              <p className="text-[11px] text-ink-muted">
                Not actually delivered — no SMS provider key is configured yet.
              </p>
            )}
            {item.messageSid && (
              <p className="text-[11px] text-ink-muted font-mono truncate">
                Ref: {item.messageSid}
              </p>
            )}
          </li>
        ))}
      </ul>

      {/* Sent Message Copy */}
      <div className="border-t border-white/80 bg-white/35 px-5 py-4">
        <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted mb-2">
          {isDemo ? 'Message that would be sent' : 'Message submitted'}
        </p>
        <pre className="glass-well whitespace-pre-wrap break-words rounded-2xl p-3.5 font-mono text-xs leading-relaxed text-ink">
          {result.message}
        </pre>
      </div>

      {/* Actions */}
      <div className="border-t border-white/80 bg-white/40 px-5 py-4 flex flex-wrap items-center gap-2.5">
        {failedItems.length > 0 && (
          <button
            type="button"
            disabled={retrying}
            onClick={() => onRetryFailed(failedItems)}
            className="sos-3d-button inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            {retrying ? 'Retrying…' : `Retry failed (${failedItems.length})`}
          </button>
        )}

        {smsFallbackTargets.length > 0 && (
          <a
            href={buildSmsHref(
              smsFallbackTargets.map((r) => r.e164),
              result.message
            )}
            className="glass-btn-secondary inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 text-xs font-semibold text-ink"
          >
            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
            Open in Messages app
            <ExternalLink className="h-3 w-3 text-ink-muted" aria-hidden="true" />
          </a>
        )}

        {isDemo && (
          <button
            type="button"
            onClick={onOpenSetup}
            className="glass-btn-secondary inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 text-xs font-semibold text-ink-secondary hover:text-ink"
          >
            Set up real SMS
          </button>
        )}

        <button
          type="button"
          onClick={onStartNew}
          className="glass-btn-dark ml-auto inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 text-xs font-semibold"
        >
          Clear &amp; start new
        </button>
      </div>
    </section>
  );
}
