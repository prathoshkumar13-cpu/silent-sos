import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Loader2, ShieldAlert } from 'lucide-react';
import type { ConfirmMode } from '../lib/storage';

interface HoldToSendButtonProps {
  disabled: boolean;
  sending: boolean;
  isDemo: boolean;
  confirmMode: ConfirmMode;
  onConfirmModeChange: (mode: ConfirmMode) => void;
  onTrigger: () => void;
  recipientCount: number;
  disabledReason?: string | null;
}

const HOLD_DURATION_MS = 1500;

export function HoldToSendButton({
  disabled,
  sending,
  isDemo,
  confirmMode,
  onConfirmModeChange,
  onTrigger,
  recipientCount,
  disabledReason,
}: HoldToSendButtonProps) {
  const [holding, setHolding] = useState(false);
  const [progress, setProgress] = useState(0);
  const [tapArmed, setTapArmed] = useState(false);

  const rafRef = useRef<number | null>(null);
  const startTimeRef = useRef<number | null>(null);
  const completedRef = useRef(false);
  const armTimerRef = useRef<number | null>(null);

  const cancelHold = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    startTimeRef.current = null;
    setHolding(false);
    setProgress(0);
  }, []);

  useEffect(() => {
    if (disabled || sending) {
      cancelHold();
      setTapArmed(false);
    }
  }, [disabled, sending, cancelHold]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (armTimerRef.current !== null) window.clearTimeout(armTimerRef.current);
    };
  }, []);

  const tick = useCallback(
    (now: number) => {
      if (startTimeRef.current === null) return;
      const elapsed = now - startTimeRef.current;
      const next = Math.min(1, elapsed / HOLD_DURATION_MS);
      setProgress(next);

      if (next >= 1) {
        completedRef.current = true;
        setHolding(false);
        setProgress(0);
        startTimeRef.current = null;
        rafRef.current = null;
        onTrigger();
        return;
      }

      rafRef.current = requestAnimationFrame(tick);
    },
    [onTrigger]
  );

  const startHold = useCallback(() => {
    if (disabled || sending || confirmMode !== 'hold') return;
    if (rafRef.current !== null) return;
    completedRef.current = false;
    setHolding(true);
    setProgress(0);
    startTimeRef.current = performance.now();
    rafRef.current = requestAnimationFrame(tick);
  }, [disabled, sending, confirmMode, tick]);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (confirmMode === 'hold') {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore if unsupported
      }
      startHold();
    }
  };

  const handlePointerUpOrCancel = () => {
    if (confirmMode === 'hold' && !completedRef.current) {
      cancelHold();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (confirmMode !== 'hold') return;
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
      e.preventDefault();
      startHold();
    }
  };

  const handleKeyUp = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (confirmMode !== 'hold') return;
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (!completedRef.current) cancelHold();
    }
  };

  const handleTapClick = () => {
    if (disabled || sending || confirmMode !== 'tap') return;
    if (!tapArmed) {
      setTapArmed(true);
      if (armTimerRef.current !== null) window.clearTimeout(armTimerRef.current);
      armTimerRef.current = window.setTimeout(() => setTapArmed(false), 5000);
      return;
    }
    if (armTimerRef.current !== null) window.clearTimeout(armTimerRef.current);
    setTapArmed(false);
    onTrigger();
  };

  const remainingSec = Math.max(0, ((1 - progress) * HOLD_DURATION_MS) / 1000).toFixed(1);
  const recipientLabel =
    recipientCount === 1 ? '1 recipient' : `${recipientCount} recipients`;

  let primaryLabel = isDemo
    ? `Hold to Preview Demo SOS (${recipientLabel})`
    : `Hold to Send SOS (${recipientLabel})`;

  if (sending) {
    primaryLabel = isDemo ? 'Preparing demo preview…' : 'Sending SOS quietly…';
  } else if (holding) {
    primaryLabel = `Keep holding… ${remainingSec}s`;
  } else if (confirmMode === 'tap') {
    primaryLabel = tapArmed
      ? isDemo
        ? `Tap again to confirm demo (${recipientLabel})`
        : `Tap again to send SOS (${recipientLabel})`
      : isDemo
        ? `Preview Demo SOS (${recipientLabel})`
        : `Send SOS (${recipientLabel})`;
  }

  return (
    <div className="space-y-3">
      <button
        type="button"
        disabled={disabled || sending}
        data-holding={holding || tapArmed ? 'true' : 'false'}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        onPointerLeave={handlePointerUpOrCancel}
        onKeyDown={handleKeyDown}
        onKeyUp={handleKeyUp}
        onBlur={handlePointerUpOrCancel}
        onClick={handleTapClick}
        onContextMenu={(e) => e.preventDefault()}
        aria-label={primaryLabel}
        className={[
          'hold-button sos-3d-button relative w-full overflow-hidden rounded-2xl px-5 py-4',
          'min-h-[64px] flex items-center justify-center gap-2.5 font-semibold text-[15px] tracking-[-0.01em]',
          disabled || sending ? 'cursor-not-allowed text-ink-muted' : 'cursor-pointer text-white',
        ].join(' ')}
      >
        {/* Quiet translucent liquid progress fill during hold */}
        {confirmMode === 'hold' && progress > 0 && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 bg-black/22 backdrop-blur-[1px] transition-none"
            style={{ width: `${progress * 100}%` }}
          />
        )}

        <span className="relative z-10 flex items-center gap-2.5 drop-shadow-[0_1px_1px_rgba(0,0,0,0.18)]">
          {sending ? (
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          ) : tapArmed ? (
            <Check className="h-5 w-5" aria-hidden="true" />
          ) : (
            <ShieldAlert className="h-5 w-5 shrink-0" aria-hidden="true" />
          )}
          <span className="tabular-nums">{primaryLabel}</span>
        </span>
      </button>

      {/* Subtle status / helper line + accessibility switch */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 text-xs text-ink-muted">
        <span aria-live="polite">
          {disabled && disabledReason
            ? disabledReason
            : confirmMode === 'hold'
              ? 'Hold 1.5s to prevent accidental sends · Silent.'
              : tapArmed
                ? 'Tap again within 5 seconds to confirm.'
                : 'Two-step tap confirmation active · Silent.'}
        </span>

        <button
          type="button"
          onClick={() => {
            setTapArmed(false);
            cancelHold();
            onConfirmModeChange(confirmMode === 'hold' ? 'tap' : 'hold');
          }}
          className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold text-ink-secondary glass-chip hover:text-ink transition-colors"
        >
          {confirmMode === 'hold' ? 'Use tap mode' : 'Use hold mode'}
        </button>
      </div>
    </div>
  );
}
