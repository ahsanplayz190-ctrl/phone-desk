import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AppWindow,
  ChevronDown,
  ChevronUp,
  Clipboard,
  FolderUp,
  Hand,
  Keyboard,
  Lock,
  Maximize2,
  Monitor,
  MousePointer2,
  Power,
  RotateCw,
  SlidersHorizontal,
  Smartphone,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { TRANSLATIONS, type Locale } from '../shared/i18n.js';
import type {
  ControlMessage,
  DisplayMode,
  InputEvent,
  MonitorInfo,
  Orientation,
  PowerActionType,
  QualityPreset,
  RouteMode,
  SessionStatus,
  WindowInfo,
} from '../shared/index.js';
import type { FileProgressState, RtcStatsSnapshot } from '../webrtcClient';
import { currentPhoneViewport } from '../signalingClient';
import { KeyboardBar } from './KeyboardBar';
import { TouchStage, type PointerMode } from './TouchStage';

interface SessionViewProps {
  deviceName: string;
  locale: Locale;
  stream: MediaStream | null;
  rtcState: RTCPeerConnectionState;
  route: RouteMode;
  stats: RtcStatsSnapshot | null;
  monitors: MonitorInfo[];
  activeMonitorId: string;
  windows: WindowInfo[];
  sessionStatus: SessionStatus | null;
  receivedFiles: Array<{ name: string; url: string; size: number }>;
  fileProgress: FileProgressState | null;
  clipboardFromPc: string;
  powerFeedback: string;
  onInput: (ev: InputEvent) => void;
  onControl: (msg: ControlMessage) => void;
  onQualityChange: (preset: QualityPreset) => void;
  onSendFile: (file: File) => void;
  onCancelTransfer: () => void;
  onResumeTransfer: () => void;
  onDisconnect: () => void;
}

type DrawerTab =
  | null
  | 'mode'
  | 'windows'
  | 'monitors'
  | 'quality'
  | 'clipboard'
  | 'files'
  | 'power';

export function SessionView({
  deviceName,
  locale,
  stream,
  rtcState,
  route,
  stats,
  monitors,
  activeMonitorId,
  windows,
  sessionStatus,
  receivedFiles,
  fileProgress,
  clipboardFromPc,
  powerFeedback,
  onInput,
  onControl,
  onQualityChange,
  onSendFile,
  onCancelTransfer,
  onResumeTransfer,
  onDisconnect,
}: SessionViewProps) {
  const t = TRANSLATIONS[locale];
  const [dockExpanded, setDockExpanded] = useState(true);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [pointerMode, setPointerMode] = useState<PointerMode>('touchpad');
  const [displayMode, setDisplayMode] = useState<DisplayMode>('fit-to-phone');
  const [qualityPreset, setQualityPreset] = useState<QualityPreset>('auto');
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const [lockedOrientation, setLockedOrientation] = useState<Orientation | null>(null);
  const [drawer, setDrawer] = useState<DrawerTab>(null);
  const [clipText, setClipText] = useState('');
  const [confirmPower, setConfirmPower] = useState<PowerActionType | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastOrientationSentRef = useRef('');

  useEffect(() => {
    if (clipboardFromPc) setClipText(clipboardFromPc);
  }, [clipboardFromPc]);

  useEffect(() => {
    if (sessionStatus?.displayMode) {
      setDisplayMode(sessionStatus.displayMode);
    }
  }, [sessionStatus?.displayMode]);

  // Keep screen awake during remote control
  useEffect(() => {
    let wakeLock: { release?: () => Promise<void> } | null = null;
    const requestWake = async () => {
      try {
        const nav = navigator as unknown as {
          wakeLock?: { request: (type: 'screen') => Promise<{ release?: () => Promise<void> }> };
        };
        if (nav.wakeLock) {
          wakeLock = await nav.wakeLock.request('screen');
        }
      } catch {
        // WakeLock optional
      }
    };
    void requestWake();
    const onVis = () => {
      if (document.visibilityState === 'visible') void requestWake();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      void wakeLock?.release?.().catch(() => {});
    };
  }, []);

  // Renegotiate viewport seamlessly when phone rotates (unless orientation is locked)
  useEffect(() => {
    const sendViewport = () => {
      const vp = currentPhoneViewport();
      const effectiveOrientation = lockedOrientation || vp.orientation;
      const effectiveVp =
        lockedOrientation && vp.orientation !== lockedOrientation
          ? {
              width: vp.height,
              height: vp.width,
              dpr: vp.dpr,
              orientation: effectiveOrientation,
            }
          : vp;
      const key = `${effectiveVp.width}x${effectiveVp.height}:${effectiveVp.orientation}`;
      if (key === lastOrientationSentRef.current) return;
      lastOrientationSentRef.current = key;
      onControl({ type: 'viewport_update', viewport: effectiveVp });
    };

    let timer: number | null = null;
    const onResize = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(sendViewport, 180);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      if (timer) window.clearTimeout(timer);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, [lockedOrientation, onControl]);

  const toggleOrientationLock = async () => {
    const current = currentPhoneViewport().orientation;
    if (lockedOrientation) {
      setLockedOrientation(null);
      try {
        const ori = screen.orientation as unknown as { unlock?: () => void };
        ori?.unlock?.();
      } catch {}
      onControl({ type: 'viewport_update', viewport: currentPhoneViewport() });
      return;
    }

    setLockedOrientation(current);
    try {
      const ori = screen.orientation as unknown as { lock?: (mode: string) => Promise<void> };
      await ori?.lock?.(current);
    } catch {
      // Browser may require fullscreen for Screen Orientation lock; state lock still honors manual choice
    }
  };

  const selectDisplayMode = (mode: DisplayMode, windowId?: string) => {
    setDisplayMode(mode);
    onControl({
      type: 'display_mode_set',
      mode,
      windowId,
      monitorId: activeMonitorId || undefined,
    });
    if (mode !== 'window-focus') {
      setDrawer(null);
    }
  };

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-black text-white select-none">
      <TouchStage
        stream={stream}
        displayMode={displayMode}
        pointerMode={pointerMode}
        audioEnabled={audioEnabled}
        onInput={onInput}
        onThreeFingerSwipe={() => {
          onControl({ type: 'windows_request' });
          setDrawer('windows');
        }}
      />

      {/* Top compact status pill & optional live stats overlay */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between px-3"
        style={{ paddingTop: 'max(10px, env(safe-area-inset-top))' }}
      >
        <div className="pointer-events-auto flex flex-col gap-1.5">
          <div className="flex items-center gap-2 rounded-full border border-white/15 bg-black/75 px-3 py-1 text-xs backdrop-blur-md">
            <span
              className={`h-2 w-2 rounded-full ${
                rtcState === 'connected' ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            />
            <span className="font-medium max-w-[120px] truncate">{deviceName}</span>
            <span className="text-[10px] uppercase text-white/60">{stats?.route || route}</span>
            {sessionStatus && (
              <span className="hidden sm:inline text-[10px] text-white/60">
                {sessionStatus.streamWidth}×{sessionStatus.streamHeight}
              </span>
            )}
          </div>

          {showStats && (
            <div className="rounded-xl border border-white/15 bg-black/80 px-3 py-2 font-mono text-[11px] tabular-nums backdrop-blur-md space-y-0.5">
              <div>
                FPS: <span className="text-emerald-400">{stats?.fps ?? 0}</span> • Ping:{' '}
                <span className="text-sky-400">{stats?.rttMs ?? 0}ms</span>
              </div>
              <div>
                Bitrate: {stats?.bitrateMbps ?? 0} Mbps • {stats?.codec || 'Auto'}
              </div>
              <div>
                Stream: {stats?.resolution || (sessionStatus ? `${sessionStatus.streamWidth}×${sessionStatus.streamHeight}` : '—')}
              </div>
            </div>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowStats((v) => !v)}
            className={`flex h-11 w-11 items-center justify-center rounded-full border backdrop-blur-md cursor-pointer ${
              showStats ? 'border-blue-400 bg-blue-600/80' : 'border-white/15 bg-black/75'
            }`}
            aria-label={t.stats}
          >
            <Activity className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (document.fullscreenElement) {
                void document.exitFullscreen?.().catch(() => {});
              } else {
                void document.documentElement.requestFullscreen?.().catch(() => {});
              }
            }}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/75 backdrop-blur-md cursor-pointer"
            aria-label="Fullscreen"
          >
            <Maximize2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onDisconnect}
            className="flex h-11 items-center gap-1.5 rounded-full bg-red-600 px-3.5 text-xs font-semibold text-white cursor-pointer"
          >
            <Power className="h-3.5 w-3.5" />
            <span className="hidden xs:inline">{t.disconnect}</span>
          </button>
        </div>
      </div>

      {/* Collapsible Thumb-Friendly Floating Toolbar */}
      {!keyboardOpen && (
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 z-30 flex flex-col items-center px-2.5"
          style={{ paddingBottom: 'max(10px, env(safe-area-inset-bottom))' }}
        >
          {dockExpanded ? (
            <div className="pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto rounded-2xl border border-white/15 bg-zinc-950/90 p-1.5 shadow-2xl backdrop-blur-md">
              <button
                type="button"
                onClick={() => setKeyboardOpen(true)}
                className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-blue-600 px-3 text-xs font-semibold cursor-pointer"
              >
                <Keyboard className="h-4 w-4" />
                <span>{t.keyboard}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setPointerMode((m) => (m === 'touchpad' ? 'direct' : 'touchpad'))
                }
                className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-white/10 px-2.5 text-xs font-medium cursor-pointer"
              >
                {pointerMode === 'touchpad' ? (
                  <MousePointer2 className="h-4 w-4 text-sky-400" />
                ) : (
                  <Hand className="h-4 w-4 text-emerald-400" />
                )}
                <span>{pointerMode === 'touchpad' ? t.touchpadMode : t.directTouchMode}</span>
              </button>

              <button
                type="button"
                onClick={() => setDrawer(drawer === 'mode' ? null : 'mode')}
                className={`flex h-11 shrink-0 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium cursor-pointer ${
                  drawer === 'mode'
                    ? 'border-blue-400 bg-blue-600/30'
                    : 'border-white/10 bg-white/10'
                }`}
              >
                <Smartphone className="h-4 w-4" />
                <span>View</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onControl({ type: 'windows_request' });
                  setDrawer(drawer === 'windows' ? null : 'windows');
                }}
                className={`flex h-11 shrink-0 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium cursor-pointer ${
                  drawer === 'windows'
                    ? 'border-blue-400 bg-blue-600/30'
                    : 'border-white/10 bg-white/10'
                }`}
              >
                <AppWindow className="h-4 w-4" />
                <span>{t.windows}</span>
              </button>

              <button
                type="button"
                onClick={() => void toggleOrientationLock()}
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border cursor-pointer ${
                  lockedOrientation
                    ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                    : 'border-white/10 bg-white/10'
                }`}
                aria-label={lockedOrientation ? t.orientationUnlock : t.orientationLock}
                title={lockedOrientation ? t.orientationUnlock : t.orientationLock}
              >
                {lockedOrientation ? <Lock className="h-4 w-4" /> : <RotateCw className="h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = !audioEnabled;
                  setAudioEnabled(next);
                  onControl({ type: 'audio_toggle', enabled: next });
                }}
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border cursor-pointer ${
                  audioEnabled
                    ? 'border-emerald-400 bg-emerald-600/30 text-emerald-300'
                    : 'border-white/10 bg-white/10'
                }`}
                aria-label={t.audio}
              >
                {audioEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={() => setDrawer(drawer === 'clipboard' ? null : 'clipboard')}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/10 cursor-pointer"
                aria-label={t.clipboard}
              >
                <Clipboard className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => setDrawer(drawer === 'files' ? null : 'files')}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/10 cursor-pointer"
                aria-label={t.files}
              >
                <FolderUp className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  onControl({ type: 'monitors_request' });
                  setDrawer(drawer === 'monitors' ? null : 'monitors');
                }}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/10 cursor-pointer"
                aria-label={t.monitors}
              >
                <Monitor className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => setDrawer(drawer === 'quality' ? null : 'quality')}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/10 cursor-pointer"
                aria-label="Quality"
              >
                <SlidersHorizontal className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => setDrawer(drawer === 'power' ? null : 'power')}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/10 cursor-pointer"
                aria-label={t.power}
              >
                <Power className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setDrawer(null);
                  setDockExpanded(false);
                }}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white/70 hover:text-white cursor-pointer"
                aria-label="Collapse toolbar"
              >
                <ChevronDown className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setDockExpanded(true)}
              className="pointer-events-auto flex h-11 items-center gap-1.5 rounded-full border border-white/20 bg-zinc-950/85 px-4 text-xs font-medium backdrop-blur-md cursor-pointer"
            >
              <ChevronUp className="h-3.5 w-3.5" />
              <span>{t.controls}</span>
            </button>
          )}
        </div>
      )}

      {/* Keyboard Extra-Keys + Native IME Input */}
      <KeyboardBar
        visible={keyboardOpen}
        onClose={() => setKeyboardOpen(false)}
        onInput={onInput}
      />

      {/* Contextual Bottom Drawer for Modes / Windows / Monitors / Quality / Clipboard / Files / Power */}
      {drawer && (
        <div
          className="fixed inset-x-3 bottom-20 z-40 mx-auto max-w-md rounded-2xl border border-white/15 bg-zinc-950/95 p-4 text-white shadow-2xl backdrop-blur-md"
          style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
        >
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold capitalize">{drawer}</h3>
            <button
              type="button"
              onClick={() => setDrawer(null)}
              className="flex h-11 w-11 items-center justify-center rounded-lg bg-white/10 cursor-pointer"
              aria-label="Close panel"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {drawer === 'mode' && (
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'fit-to-phone', label: t.fitToPhone, desc: 'Adapts PC screen to phone ratio' },
                  { id: 'window-focus', label: t.windowFocus, desc: 'Focus & fit one app window' },
                  { id: 'smart-zoom', label: t.smartZoom, desc: 'Auto-follow cursor zoom' },
                  { id: 'original', label: t.originalDesktop, desc: 'Full screen + pinch zoom' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    if (m.id === 'window-focus') {
                      onControl({ type: 'windows_request' });
                      setDrawer('windows');
                    } else {
                      selectDisplayMode(m.id);
                    }
                  }}
                  className={`rounded-xl border p-3 text-left cursor-pointer ${
                    displayMode === m.id
                      ? 'border-blue-400 bg-blue-600/25'
                      : 'border-white/10 bg-white/5'
                  }`}
                >
                  <div className="text-xs font-semibold">{m.label}</div>
                  <div className="mt-0.5 text-[11px] text-white/60">{m.desc}</div>
                </button>
              ))}
            </div>
          )}

          {drawer === 'windows' && (
            <div className="max-h-64 space-y-1.5 overflow-y-auto">
              {windows.length === 0 ? (
                <p className="text-xs text-white/60">No open windows found.</p>
              ) : (
                windows.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => {
                      selectDisplayMode('window-focus', w.id);
                      setDrawer(null);
                    }}
                    className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-left hover:border-blue-400 cursor-pointer"
                  >
                    <div className="min-w-0 pr-2">
                      <div className="truncate text-xs font-semibold">{w.title}</div>
                      <div className="text-[11px] text-white/50">{w.processName || 'App'}</div>
                    </div>
                    <span className="shrink-0 text-[11px] text-blue-400">Focus</span>
                  </button>
                ))
              )}
            </div>
          )}

          {drawer === 'monitors' && (
            <div className="space-y-1.5">
              {monitors.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    onControl({ type: 'display_mode_set', mode: displayMode, monitorId: m.id });
                    setDrawer(null);
                  }}
                  className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left cursor-pointer ${
                    activeMonitorId === m.id
                      ? 'border-blue-400 bg-blue-600/25'
                      : 'border-white/10 bg-white/5'
                  }`}
                >
                  <div>
                    <div className="text-xs font-semibold">
                      {m.name} {m.primary ? '(Primary)' : ''}
                    </div>
                    <div className="font-mono text-[11px] text-white/60">
                      {m.width}×{m.height}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}

          {drawer === 'quality' && (
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'auto', label: t.qualityAuto, desc: 'Adaptive 60fps' },
                  { id: 'speed', label: t.qualitySpeed, desc: 'Lowest latency (2.5M)' },
                  { id: 'balanced', label: t.qualityBalanced, desc: 'Crisp & fluid (5M)' },
                  { id: 'quality', label: t.qualityHigh, desc: 'Sharp text (12M)' },
                ] as const
              ).map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => {
                    setQualityPreset(q.id);
                    onQualityChange(q.id);
                    setDrawer(null);
                  }}
                  className={`rounded-xl border p-3 text-left cursor-pointer ${
                    qualityPreset === q.id
                      ? 'border-blue-400 bg-blue-600/25'
                      : 'border-white/10 bg-white/5'
                  }`}
                >
                  <div className="text-xs font-semibold">{q.label}</div>
                  <div className="text-[11px] text-white/60">{q.desc}</div>
                </button>
              ))}
            </div>
          )}

          {drawer === 'clipboard' && (
            <div className="space-y-3">
              <textarea
                rows={4}
                value={clipText}
                onChange={(e) => setClipText(e.target.value)}
                placeholder="Type or paste text to send to PC clipboard…"
                className="w-full rounded-xl border border-white/15 bg-black/50 p-2.5 text-xs outline-none focus:border-blue-400"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const txt = await navigator.clipboard.readText();
                      setClipText(txt);
                    } catch {}
                  }}
                  className="flex-1 h-10 rounded-xl border border-white/15 bg-white/10 text-xs font-medium cursor-pointer"
                >
                  Paste Phone
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onControl({
                      type: 'clipboard_sync',
                      text: clipText,
                      timestamp: Date.now(),
                    });
                    setDrawer(null);
                  }}
                  className="flex-1 h-10 rounded-xl bg-blue-600 text-xs font-semibold cursor-pointer"
                >
                  Send to PC
                </button>
              </div>
            </div>
          )}

          {drawer === 'files' && (
            <div className="space-y-3">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files || []);
                  for (const f of files) onSendFile(f);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-xs font-semibold cursor-pointer"
              >
                <FolderUp className="h-4 w-4" />
                <span>Send Files from Phone to PC</span>
              </button>

              {fileProgress && (
                <div className="rounded-xl border border-white/10 bg-white/5 p-3 text-xs space-y-2">
                  <div className="flex justify-between gap-2">
                    <span className="truncate">{fileProgress.name}</span>
                    <span>
                      {fileProgress.paused ? 'Paused · ' : ''}
                      {fileProgress.progress}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-blue-500 transition-all"
                      style={{ width: `${fileProgress.progress}%` }}
                    />
                  </div>
                  <div className="flex gap-2">
                    {fileProgress.paused && (
                      <button
                        type="button"
                        onClick={onResumeTransfer}
                        className="flex-1 h-11 rounded-lg bg-blue-600 text-xs font-semibold cursor-pointer"
                      >
                        Resume
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onCancelTransfer}
                      className="flex-1 h-11 rounded-lg border border-red-400/40 bg-red-500/15 text-xs font-semibold text-red-300 cursor-pointer"
                    >
                      Cancel Transfer
                    </button>
                  </div>
                </div>
              )}

              {receivedFiles.length > 0 && (
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  <div className="text-[11px] text-white/60">Received from PC</div>
                  {receivedFiles.map((f, i) => (
                    <a
                      key={`${f.name}-${i}`}
                      href={f.url}
                      download={f.name}
                      className="flex items-center justify-between rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-blue-300"
                    >
                      <span className="truncate">{f.name}</span>
                      <span>Save</span>
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}

          {drawer === 'power' && (
            <div className="space-y-2.5">
              {powerFeedback && (
                <div className="rounded-lg bg-white/10 px-3 py-2 text-xs text-emerald-300">
                  {powerFeedback}
                </div>
              )}
              {confirmPower ? (
                <div className="rounded-xl border border-red-500/40 bg-red-500/15 p-3 space-y-2.5">
                  <div className="text-xs font-semibold">
                    Confirm PC {confirmPower.toUpperCase()}?
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmPower(null)}
                      className="flex-1 h-9 rounded-lg border border-white/15 text-xs cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onControl({ type: 'power_action', action: confirmPower, confirmed: true });
                        setConfirmPower(null);
                      }}
                      className="flex-1 h-9 rounded-lg bg-red-600 text-xs font-semibold cursor-pointer"
                    >
                      Confirm
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onControl({ type: 'power_action', action: 'lock', confirmed: true })
                    }
                    className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 text-xs font-medium cursor-pointer"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    <span>{t.lockPc}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmPower('sleep')}
                    className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 text-xs font-medium cursor-pointer"
                  >
                    <span>{t.sleepPc}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmPower('restart')}
                    className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 text-xs font-medium cursor-pointer"
                  >
                    <span>{t.restartPc}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmPower('shutdown')}
                    className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/15 text-xs font-medium text-red-300 cursor-pointer"
                  >
                    <span>{t.shutdownPc}</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
