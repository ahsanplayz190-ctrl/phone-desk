import { useEffect, useRef, useState } from 'react';
import {
  Clock,
  Lock,
  LogOut,
  Moon,
  Power,
  RotateCcw,
  ShieldOff,
  XCircle,
  Zap,
} from 'lucide-react';
import { TRANSLATIONS, type Locale } from '../shared/i18n.js';
import type { ControlMessage, PowerActionType } from '../shared/index.js';

interface PowerSheetProps {
  locale: Locale;
  allowed: boolean;
  feedback: {
    action: PowerActionType;
    ok: boolean;
    message?: string;
    wolHint?: boolean;
  } | null;
  canWakeOnLan: boolean;
  onWakeOnLan?: () => void;
  onControl: (msg: ControlMessage) => void;
}

const HOLD_REQUIRED_ACTIONS = new Set<PowerActionType>(['shutdown', 'restart', 'signout', 'hibernate']);

export function PowerSheet({
  locale,
  allowed,
  feedback,
  canWakeOnLan,
  onWakeOnLan,
  onControl,
}: PowerSheetProps) {
  const t = TRANSLATIONS[locale];
  const [timerMinutes, setTimerMinutes] = useState<number>(0);
  const [customMinutes, setCustomMinutes] = useState('');
  const [selectedDestructive, setSelectedDestructive] = useState<PowerActionType | null>(null);
  const [holdProgress, setHoldProgress] = useState(0);
  const holdTimerRef = useRef<number | null>(null);
  const holdStartRef = useRef(0);

  const stopHold = () => {
    if (holdTimerRef.current !== null) {
      window.clearInterval(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setHoldProgress(0);
  };

  useEffect(() => () => stopHold(), []);

  const effectiveDelaySeconds = () => {
    const mins = customMinutes.trim() ? Number(customMinutes) : timerMinutes;
    if (!Number.isFinite(mins) || mins <= 0) return 0;
    return Math.min(86400, Math.round(mins * 60));
  };

  const dispatchPower = (action: PowerActionType) => {
    onControl({
      type: 'power_action',
      action,
      confirmed: true,
      delaySeconds: action === 'cancel_shutdown' ? 0 : effectiveDelaySeconds(),
    });
    setSelectedDestructive(null);
    stopHold();
  };

  const startHold = (action: PowerActionType) => {
    stopHold();
    holdStartRef.current = performance.now();
    holdTimerRef.current = window.setInterval(() => {
      const elapsed = performance.now() - holdStartRef.current;
      const pct = Math.min(100, Math.round((elapsed / 1100) * 100));
      setHoldProgress(pct);
      if (pct >= 100) {
        dispatchPower(action);
      }
    }, 30);
  };

  if (!allowed) {
    return (
      <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs text-amber-200 flex items-start gap-2.5">
        <ShieldOff className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
        <div>
          <div className="font-semibold">Power Controls Disabled</div>
          <p className="mt-1 text-white/75">
            Enable “Power Actions” permission for this phone in PhoneDesk Desktop → Devices.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {feedback && (
        <div
          className={`rounded-xl border px-3 py-2.5 text-xs space-y-2 ${
            feedback.ok
              ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-200'
              : 'border-red-500/35 bg-red-500/15 text-red-200'
          }`}
        >
          <div>{feedback.message || (feedback.ok ? 'Done' : 'Failed')}</div>
          {feedback.ok && feedback.wolHint && (
            <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2 text-[11px] text-white/80">
              <span>{t.pcSleepingWolHint}</span>
              {canWakeOnLan && onWakeOnLan && (
                <button
                  type="button"
                  onClick={onWakeOnLan}
                  className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg bg-amber-500 px-2.5 font-semibold text-slate-950 cursor-pointer"
                >
                  <Zap className="h-3.5 w-3.5" />
                  <span>{t.wakeOnLan}</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Timer selector */}
      <div className="rounded-xl border border-white/10 bg-white/5 p-2.5 space-y-2">
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-white/70">
          <Clock className="h-3.5 w-3.5" />
          <span>{t.timerMinutes}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {[0, 15, 30, 60].map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setTimerMinutes(m);
                setCustomMinutes('');
              }}
              className={`h-9 rounded-lg px-2.5 text-xs font-semibold cursor-pointer ${
                !customMinutes && timerMinutes === m
                  ? 'bg-sky-500 text-slate-950'
                  : 'border border-white/15 bg-white/5 text-white/85'
              }`}
            >
              {m === 0 ? t.now : `${m}m`}
            </button>
          ))}
          <input
            type="number"
            min={1}
            max={1440}
            value={customMinutes}
            onChange={(e) => setCustomMinutes(e.target.value)}
            placeholder="Min"
            aria-label="Custom minutes"
            className="h-9 w-16 rounded-lg border border-white/15 bg-black/40 px-2 text-center text-xs outline-none focus:border-sky-400"
          />
        </div>
      </div>

      {selectedDestructive && HOLD_REQUIRED_ACTIONS.has(selectedDestructive) ? (
        <div className="rounded-2xl border border-red-500/40 bg-red-500/15 p-3.5 space-y-3">
          <div className="text-xs font-semibold text-red-100">
            {selectedDestructive.toUpperCase()}
            {effectiveDelaySeconds() > 0 ? ` in ${Math.round(effectiveDelaySeconds() / 60)} min` : ' now'}
          </div>
          <button
            type="button"
            onPointerDown={() => startHold(selectedDestructive)}
            onPointerUp={stopHold}
            onPointerLeave={stopHold}
            onPointerCancel={stopHold}
            onTouchCancel={stopHold}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                if (!holdTimerRef.current) startHold(selectedDestructive);
              }
            }}
            onKeyUp={stopHold}
            className="relative h-12 w-full overflow-hidden rounded-xl bg-red-600 text-xs font-bold text-white select-none cursor-pointer touch-none"
          >
            <span
              className="absolute inset-y-0 left-0 bg-red-400/50 transition-none"
              style={{ width: `${holdProgress}%` }}
            />
            <span className="relative z-10">{t.holdToConfirm}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              stopHold();
              setSelectedDestructive(null);
            }}
            className="h-10 w-full rounded-xl border border-white/15 text-xs font-medium cursor-pointer"
          >
            {t.cancel}
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => dispatchPower('lock')}
              className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 text-xs font-medium cursor-pointer"
            >
              <Lock className="h-3.5 w-3.5 text-sky-400" />
              <span>{t.lockPc}</span>
            </button>
            <button
              type="button"
              onClick={() => dispatchPower('sleep')}
              className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 text-xs font-medium cursor-pointer"
            >
              <Moon className="h-3.5 w-3.5 text-indigo-300" />
              <span>{t.sleepPc}</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedDestructive('hibernate')}
              className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 text-xs font-medium cursor-pointer"
            >
              <span>{t.hibernatePc}</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedDestructive('signout')}
              className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 text-xs font-medium cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5 text-amber-300" />
              <span>{t.signOutPc}</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedDestructive('restart')}
              className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs font-medium text-amber-200 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{t.restartPc}</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedDestructive('shutdown')}
              className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-red-500/35 bg-red-500/15 text-xs font-medium text-red-200 cursor-pointer"
            >
              <Power className="h-3.5 w-3.5" />
              <span>{t.shutdownPc}</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => dispatchPower('cancel_shutdown')}
            className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 text-xs font-medium text-white/85 cursor-pointer"
          >
            <XCircle className="h-3.5 w-3.5" />
            <span>{t.cancelShutdown}</span>
          </button>
        </div>
      )}
    </div>
  );
}
