import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ClipboardPaste,
  Crown,
  KeyRound,
  Languages,
  Laptop,
  Loader2,
  Moon,
  QrCode,
  RefreshCw,
  Settings,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import {
  APP_VERSION,
  DEFAULT_SESSION_PERMISSIONS,
  formatDeviceId,
  isValidDeviceId,
  normalizeDeviceId,
  PROTOCOL_VERSION,
} from './shared/identity.js';
import { TRANSLATIONS } from './shared/i18n.js';
import type {
  AppState,
  DevicePermissions,
  MonitorInfo,
  NearbyDevice,
  PowerActionType,
  RouteMode,
  SecondaryDisplayStatus,
  SessionStatus,
  WindowInfo,
  WorkspaceEntry,
} from './shared/index.js';
import type { ServerHealthInfo, SignalingClient } from './signalingClient';
import {
  isLanModeContext,
  loadPrefs,
  pushCommandHistory,
  removeSavedPc,
  savePrefs,
  upsertSavedPc,
  type ClientPreferences,
  type SavedPc,
} from './storage';
import type { FileProgressState, RtcStatsSnapshot, WebRtcClient } from './webrtcClient';

const SessionView = lazy(() =>
  import('./components/SessionView').then((m) => ({ default: m.SessionView })),
);

type ScreenStep = 'landing' | 'pin' | 'waiting' | 'session';

export function App() {
  const [prefs, setPrefs] = useState<ClientPreferences>(() => loadPrefs());
  const [step, setStep] = useState<ScreenStep>('landing');
  const [signalingOnline, setSignalingOnline] = useState(false);
  const [serverInfo, setServerInfo] = useState<ServerHealthInfo | null>(null);
  const [swUpdateWorker, setSwUpdateWorker] = useState<ServiceWorker | null>(null);
  const [nearby, setNearby] = useState<NearbyDevice[]>([]);
  const [scanningNearby, setScanningNearby] = useState(() => isLanModeContext());
  const [pcIdInput, setPcIdInput] = useState('');
  const [targetDevice, setTargetDevice] = useState<{
    deviceId: string;
    deviceName: string;
    lanAddresses?: string[];
    lanPort?: number;
    macAddress?: string;
    unattended?: boolean;
  } | null>(null);
  const [secretInput, setSecretInput] = useState('');
  const [rememberDevice, setRememberDevice] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');
  const [lockoutSec, setLockoutSec] = useState(0);
  const [activeRoute, setActiveRoute] = useState<RouteMode>('p2p');
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [sigUrlDraft, setSigUrlDraft] = useState(() => loadPrefs().signalingUrl);
  const [clientNameDraft, setClientNameDraft] = useState(() => loadPrefs().clientName);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [rtcState, setRtcState] = useState<RTCPeerConnectionState>('new');
  const [stats, setStats] = useState<RtcStatsSnapshot | null>(null);
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  const [activeMonitorId, setActiveMonitorId] = useState('');
  const [windows, setWindows] = useState<WindowInfo[]>([]);
  const [activeWindowId, setActiveWindowId] = useState<string | undefined>(undefined);
  const [sessionStatus, setSessionStatus] = useState<SessionStatus | null>(null);
  const [permissions, setPermissions] = useState<DevicePermissions>(DEFAULT_SESSION_PERMISSIONS);
  const [secondaryStatus, setSecondaryStatus] = useState<SecondaryDisplayStatus | null>(null);
  const [appState, setAppState] = useState<AppState | null>(null);
  const [appActionFeedback, setAppActionFeedback] = useState('');
  const [workspaceList, setWorkspaceList] = useState<{
    rootPath: string;
    currentPath: string;
    entries: WorkspaceEntry[];
    error?: string;
  } | null>(null);
  const [workspaceFile, setWorkspaceFile] = useState<{
    path: string;
    content: string;
    language: string;
    truncated: boolean;
    writable: boolean;
    error?: string;
  } | null>(null);
  const [workspaceDiff, setWorkspaceDiff] = useState<{
    path: string;
    diff: string;
    error?: string;
  } | null>(null);
  const [receivedFiles, setReceivedFiles] = useState<
    Array<{ name: string; url: string; size: number }>
  >([]);
  const [fileProgress, setFileProgress] = useState<FileProgressState | null>(null);
  const [clipboardFromPc, setClipboardFromPc] = useState('');
  const [powerFeedback, setPowerFeedback] = useState<{
    action: PowerActionType;
    ok: boolean;
    message?: string;
    wolHint?: boolean;
  } | null>(null);

  const lanContext = isLanModeContext();

  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const targetRef = useRef(targetDevice);
  targetRef.current = targetDevice;
  const sessionTokenRef = useRef(sessionToken);
  sessionTokenRef.current = sessionToken;
  const receivedUrlsRef = useRef<string[]>([]);
  const iceRestartTimerRef = useRef<number | null>(null);
  const pendingRetrySecretRef = useRef<{ secret: string; remember: boolean } | null>(null);

  const signalingRef = useRef<SignalingClient | null>(null);
  const rtcRef = useRef<WebRtcClient | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', prefs.theme === 'dark');
  }, [prefs.theme]);

  useEffect(() => {
    if (lockoutSec <= 0) return;
    const t = window.setInterval(() => {
      setLockoutSec((s) => (s <= 1 ? 0 : s - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [lockoutSec]);

  const clearIceRestartTimer = () => {
    if (iceRestartTimerRef.current !== null) {
      window.clearTimeout(iceRestartTimerRef.current);
      iceRestartTimerRef.current = null;
    }
  };

  const cleanupSessionState = () => {
    clearIceRestartTimer();
    for (const u of receivedUrlsRef.current) {
      URL.revokeObjectURL(u);
    }
    receivedUrlsRef.current = [];
    setReceivedFiles([]);
    setFileProgress(null);
    setSessionStatus(null);
    setMonitors([]);
    setWindows([]);
    setActiveWindowId(undefined);
    setSecondaryStatus(null);
    setAppState(null);
    setAppActionFeedback('');
    setWorkspaceList(null);
    setWorkspaceFile(null);
    setWorkspaceDiff(null);
    setPowerFeedback(null);
  };

  const disconnectSession = () => {
    const tok = sessionTokenRef.current;
    const tgt = targetRef.current;
    if (tok && tgt) {
      signalingRef.current?.sendSessionEnd(tok, tgt.deviceId, prefsRef.current.clientId);
    }
    rtcRef.current?.close();
    setRemoteStream(null);
    setSessionToken(null);
    setRtcState('new');
    setStats(null);
    cleanupSessionState();
    setStep('landing');
  };

  const showTempFeedback = (msg: string) => {
    setAppActionFeedback(msg);
    window.setTimeout(() => setAppActionFeedback((cur) => (cur === msg ? '' : cur)), 3200);
  };

  const ensureRtcClient = async (): Promise<WebRtcClient> => {
    if (rtcRef.current) return rtcRef.current;
    const { WebRtcClient: RtcCls } = await import('./webrtcClient');
    const rtc = new RtcCls({
      onRemoteStream: (stream) => setRemoteStream(stream),
      onConnectionState: (st) => {
        setRtcState(st);
        if (st === 'connected') {
          clearIceRestartTimer();
          return;
        }
        if (st === 'failed' || st === 'disconnected') {
          clearIceRestartTimer();
          iceRestartTimerRef.current = window.setTimeout(async () => {
            const tok = sessionTokenRef.current;
            const tgt = targetRef.current;
            if (!tok || !tgt) return;
            const sdp = await rtc.restartIce();
            if (sdp) {
              signalingRef.current?.sendOffer({
                sessionToken: tok,
                targetDeviceId: tgt.deviceId,
                clientId: prefsRef.current.clientId,
                sdp,
              });
            }
          }, 2200);
        }
      },
      onControlMessage: (msg) => {
        switch (msg.type) {
          case 'monitors_list':
            setMonitors(msg.monitors);
            setActiveMonitorId(msg.activeMonitorId);
            break;
          case 'windows_list':
            setWindows(msg.windows);
            if (msg.activeWindowId) setActiveWindowId(msg.activeWindowId);
            break;
          case 'window_action_result':
            if (msg.message) showTempFeedback(msg.message);
            break;
          case 'session_status':
            setSessionStatus(msg);
            setActiveMonitorId(msg.activeMonitorId);
            if (msg.permissions) setPermissions(msg.permissions);
            if (msg.secondaryDisplay) {
              setSecondaryStatus({
                type: 'secondary_display_status',
                ...msg.secondaryDisplay,
              });
            }
            break;
          case 'secondary_display_status':
            setSecondaryStatus(msg);
            break;
          case 'app_state':
            setAppState(msg);
            setActiveWindowId(msg.windowId);
            break;
          case 'app_action_result':
            if (msg.message) showTempFeedback(msg.message);
            break;
          case 'workspace_list_result':
            setWorkspaceList({
              rootPath: msg.rootPath,
              currentPath: msg.currentPath,
              entries: msg.entries,
              error: msg.error,
            });
            break;
          case 'workspace_file_content':
            setWorkspaceFile({
              path: msg.path,
              content: msg.content,
              language: msg.language,
              truncated: msg.truncated,
              writable: msg.writable,
              error: msg.error,
            });
            break;
          case 'workspace_file_write_result':
            showTempFeedback(msg.message || (msg.ok ? 'Saved' : 'Save failed'));
            break;
          case 'workspace_diff_result':
            setWorkspaceDiff({ path: msg.path, diff: msg.diff, error: msg.error });
            break;
          case 'permission_denied':
            showTempFeedback(msg.message);
            break;
          case 'clipboard_sync':
            setClipboardFromPc(msg.text);
            void navigator.clipboard?.writeText?.(msg.text).catch(() => {});
            break;
          case 'power_action_result':
            setPowerFeedback({
              action: msg.action,
              ok: msg.ok,
              message: msg.message,
              wolHint: msg.wolHint,
            });
            break;
          default:
            break;
        }
      },
      onStats: (st) => setStats(st),
      onFileReceived: ({ name, blob }) => {
        const url = URL.createObjectURL(blob);
        receivedUrlsRef.current.push(url);
        setReceivedFiles((prev) => [{ name, url, size: blob.size }, ...prev]);
        setFileProgress(null);
        showTempFeedback(`Downloaded ${name}`);
      },
      onFileProgress: (info) => setFileProgress(info),
      onSendIce: (cand) => {
        const tok = sessionTokenRef.current;
        const tgt = targetRef.current;
        if (tok && tgt) {
          signalingRef.current?.sendIce({
            sessionToken: tok,
            targetDeviceId: tgt.deviceId,
            clientId: prefsRef.current.clientId,
            candidate: cand,
          });
        }
      },
    });
    rtcRef.current = rtc;
    return rtc;
  };

  const ensureSignalingClient = async (): Promise<SignalingClient> => {
    if (signalingRef.current) return signalingRef.current;
    const { SignalingClient: SigCls } = await import('./signalingClient');
    const sig = new SigCls({
      onNearbyDevices: (devices) => {
        setNearby(devices);
        setScanningNearby(false);
      },
      onChallenge: async (ch) => {
        const tgt = targetRef.current;
        if (!tgt) return;

        const retry = pendingRetrySecretRef.current;
        if (retry !== null) {
          pendingRetrySecretRef.current = null;
          try {
            await sig.submitCredentials({
              targetDeviceId: tgt.deviceId,
              clientId: prefsRef.current.clientId,
              secret: retry.secret,
              rememberDevice: retry.remember,
            });
            return;
          } catch {
            // Fall through to PIN screen
          }
        }

        const saved = prefsRef.current.savedPcs.find((p) => p.deviceId === tgt.deviceId);
        // 1. Public-key trusted device auth (PIN-less)
        if (ch.trustedKeyAccepted && saved?.trustedKeyId) {
          try {
            await sig.submitCredentials({
              targetDeviceId: tgt.deviceId,
              clientId: prefsRef.current.clientId,
              secret: '',
              useTrustedKey: true,
            });
            return;
          } catch {
            // Fall through to PIN screen
          }
        }

        // 2. Legacy token fallback if present
        if (ch.trustedTokenAccepted && saved?.trustedTokenId && saved?.trustedTokenSecret) {
          try {
            await sig.submitCredentials({
              targetDeviceId: tgt.deviceId,
              clientId: prefsRef.current.clientId,
              secret: '',
              trustedTokenId: saved.trustedTokenId,
              trustedTokenSecret: saved.trustedTokenSecret,
            });
            return;
          } catch {
            // Fall through to PIN screen
          }
        }

        setStep('pin');
      },
      onApprovalPending: () => {
        setStep('waiting');
      },
      onConnectResult: async (res) => {
        if (!res.accepted) {
          if (res.lockoutRemainingMs && res.lockoutRemainingMs > 0) {
            setLockoutSec(Math.ceil(res.lockoutRemainingMs / 1000));
          }
          // If trusted key was revoked on PC, clear local trusted marker so next try asks for PIN
          if (res.reason?.toLowerCase().includes('revoked')) {
            const existing = prefsRef.current.savedPcs.find(
              (p) => p.deviceId === res.targetDeviceId,
            );
            if (existing) {
              const updated = upsertSavedPc(prefsRef.current, {
                ...existing,
                trustedKeyId: undefined,
                isPrimary: undefined,
                trustedTokenId: undefined,
                trustedTokenSecret: undefined,
              });
              setPrefs(updated);
            }
          }
          setErrorMsg(
            res.attemptsRemaining !== undefined
              ? `${res.reason || 'Denied'} (${res.attemptsRemaining} attempts left)`
              : res.reason || 'Connection refused',
          );
          setStep((prev) => (prev === 'waiting' ? 'pin' : prev));
          return;
        }

        if (!res.sessionToken) return;
        setErrorMsg('');
        setSessionToken(res.sessionToken);
        if (res.routeHint) setActiveRoute(res.routeHint);
        if (res.permissions) setPermissions(res.permissions);

        const tgt = targetRef.current;
        const prevSaved = prefsRef.current.savedPcs.find((p) => p.deviceId === res.targetDeviceId);
        const nextPrefs = upsertSavedPc(prefsRef.current, {
          deviceId: res.targetDeviceId,
          deviceName: res.deviceName || tgt?.deviceName || `PC ${res.targetDeviceId}`,
          trustedKeyId: res.trustedDeviceRegistered?.keyId ?? prevSaved?.trustedKeyId,
          isPrimary: res.trustedDeviceRegistered?.isPrimary ?? prevSaved?.isPrimary,
          trustedTokenId: res.trustedDeviceToken?.id ?? prevSaved?.trustedTokenId,
          trustedTokenSecret: res.trustedDeviceToken?.secret ?? prevSaved?.trustedTokenSecret,
          macAddress: tgt?.macAddress ?? prevSaved?.macAddress,
          lastLanHost: tgt?.lanAddresses?.[0]
            ? `${tgt.lanAddresses[0]}:${tgt.lanPort || 47890}`
            : prevSaved?.lastLanHost,
          lastConnectedAt: Date.now(),
        });
        setPrefs(nextPrefs);
        setStep('session');

        const rtc = await ensureRtcClient();
        const sdp = await rtc.startOffer(res.iceServers || []);
        sig.sendOffer({
          sessionToken: res.sessionToken,
          targetDeviceId: res.targetDeviceId,
          clientId: prefsRef.current.clientId,
          sdp,
        });
      },
      onWebRtcAnswer: (msg) => {
        void rtcRef.current?.handleAnswer(msg.sdp);
      },
      onWebRtcIce: (msg) => {
        void rtcRef.current?.addIceCandidate(msg.candidate);
      },
      onSessionEnd: (reason) => {
        setErrorMsg(reason);
        rtcRef.current?.close();
        setRemoteStream(null);
        setSessionToken(null);
        cleanupSessionState();
        setStep('landing');
      },
      onStatusChange: (connected) => setSignalingOnline(connected),
      onServerInfo: (info) => setServerInfo(info),
      onError: (message, code) => {
        if (code === 'DESKTOP_OUTDATED' || code === 'SERVER_OUTDATED') {
          setErrorMsg(
            message ||
              (code === 'SERVER_OUTDATED'
                ? TRANSLATIONS[prefsRef.current.locale].serverOutdatedError
                : TRANSLATIONS[prefsRef.current.locale].updateDesktopRequired),
          );
          setStep('landing');
          return;
        }
        setErrorMsg(message);
        if (code === 'INVALID_SESSION') {
          rtcRef.current?.close();
          setRemoteStream(null);
          setSessionToken(null);
          cleanupSessionState();
          setStep('landing');
        }
      },
    });
    signalingRef.current = sig;
    return sig;
  };

  useEffect(() => {
    let disposed = false;

    const refreshDiscovery = async () => {
      const url = prefsRef.current.signalingUrl;
      if (!url) {
        setScanningNearby(false);
        return;
      }
      const sig = await ensureSignalingClient();
      if (disposed) return;
      if (isLanModeContext()) {
        setScanningNearby(true);
      }
      try {
        await sig.connectEndpoint(url);
        if (isLanModeContext()) {
          sig.requestNearby();
        }
      } catch {
        if (isLanModeContext()) {
          const list = await sig.fetchNearbyHttp(url);
          setNearby(list);
        }
        setScanningNearby(false);
      }
    };
    void refreshDiscovery();

    const params = new URLSearchParams(window.location.search);
    const qrId = params.get('id');
    if (qrId && isValidDeviceId(qrId)) {
      setPcIdInput(formatDeviceId(qrId));
    }

    const onSwUpdate = (ev: Event) => {
      const worker = (ev as CustomEvent<{ worker?: ServiceWorker }>).detail?.worker;
      if (worker) setSwUpdateWorker(worker);
    };
    window.addEventListener('phonedesk-sw-update', onSwUpdate);

    return () => {
      disposed = true;
      window.removeEventListener('phonedesk-sw-update', onSwUpdate);
      clearIceRestartTimer();
      rtcRef.current?.close();
      signalingRef.current?.disconnect();
    };
  }, []);

  const t = TRANSLATIONS[prefs.locale];

  const updatePrefs = (next: Partial<ClientPreferences>) => {
    const merged = { ...prefs, ...next };
    setPrefs(merged);
    savePrefs(merged);
  };

  const refreshNearby = async () => {
    if (!prefs.signalingUrl) {
      setErrorMsg(t.signalingNotConfigured);
      return;
    }
    if (lanContext) setScanningNearby(true);
    try {
      const sig = await ensureSignalingClient();
      await sig.connectEndpoint(prefs.signalingUrl);
      if (lanContext) sig.requestNearby();
    } catch {
      if (lanContext) {
        const sig = await ensureSignalingClient();
        const list = await sig.fetchNearbyHttp(prefs.signalingUrl);
        setNearby(list);
      }
      setScanningNearby(false);
    }
  };

  const initiateConnect = async (target: {
    deviceId: string;
    deviceName: string;
    lanAddresses?: string[];
    lanPort?: number;
    macAddress?: string;
    unattended?: boolean;
  }) => {
    setErrorMsg('');
    setSecretInput('');
    setTargetDevice(target);
    if (!prefs.signalingUrl && !lanContext) {
      setErrorMsg(t.signalingNotConfigured);
      return;
    }
    try {
      const sig = await ensureSignalingClient();
      const route = await sig.connectBestRoute(
        prefs.signalingUrl,
        lanContext && target.lanAddresses && target.lanPort
          ? { lanAddresses: target.lanAddresses, lanPort: target.lanPort }
          : undefined,
      );
      setActiveRoute(route);
      const saved = prefs.savedPcs.find((p) => p.deviceId === target.deviceId);
      await sig.startConnection({
        targetDeviceId: target.deviceId,
        clientId: prefs.clientId,
        clientName: prefs.clientName,
        trustedTokenId: saved?.trustedTokenId,
        trustedKeyId: saved?.trustedKeyId,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reach PC');
    }
  };

  const handleSubmitPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetDevice || lockoutSec > 0) return;
    setErrorMsg('');
    const secret = secretInput.trim();
    try {
      const sig = await ensureSignalingClient();
      if (sig.hasActiveChallenge()) {
        await sig.submitCredentials({
          targetDeviceId: targetDevice.deviceId,
          clientId: prefs.clientId,
          secret,
          rememberDevice,
        });
      } else {
        pendingRetrySecretRef.current = { secret, remember: rememberDevice };
        await sig.startConnection({
          targetDeviceId: targetDevice.deviceId,
          clientId: prefs.clientId,
          clientName: prefs.clientName,
        });
      }
    } catch (err) {
      pendingRetrySecretRef.current = null;
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed');
    }
  };

  const triggerWakeOnLan = async (pc: { deviceName: string; macAddress?: string }) => {
    if (!pc.macAddress || !prefs.signalingUrl) return;
    setErrorMsg('');
    const ok = await signalingRef.current?.sendWakeOnLan(prefs.signalingUrl, pc.macAddress);
    if (ok) {
      setNoticeMsg(`Wake-on-LAN packet sent to ${pc.deviceName}`);
      window.setTimeout(() => setNoticeMsg(''), 4000);
    } else {
      setErrorMsg('Wake-on-LAN failed — ensure signaling server is on the same LAN.');
    }
  };

  const normalizedInput = useMemo(() => normalizeDeviceId(pcIdInput), [pcIdInput]);

  if (step === 'session') {
    const savedMac =
      targetDevice?.macAddress ||
      prefs.savedPcs.find((p) => p.deviceId === targetDevice?.deviceId)?.macAddress;
    return (
      <Suspense
        fallback={
          <div className="flex h-[100dvh] items-center justify-center bg-black text-white">
            <Loader2 className="h-7 w-7 animate-spin text-sky-400" />
          </div>
        }
      >
        <SessionView
          deviceName={targetDevice?.deviceName || 'PC'}
          locale={prefs.locale}
          stream={remoteStream}
          rtcState={rtcState}
          route={activeRoute}
          stats={stats}
          monitors={monitors}
          activeMonitorId={activeMonitorId}
          windows={windows}
          activeWindowId={activeWindowId}
          sessionStatus={sessionStatus}
          permissions={permissions}
          secondaryStatus={secondaryStatus}
          appState={appState}
          appActionFeedback={appActionFeedback}
          commandHistory={prefs.commandHistory}
          snippets={prefs.commandSnippets}
          workspaceList={workspaceList}
          workspaceFile={workspaceFile}
          workspaceDiff={workspaceDiff}
          receivedFiles={receivedFiles}
          fileProgress={fileProgress}
          clipboardFromPc={clipboardFromPc}
          powerFeedback={powerFeedback}
          canWakeOnLan={Boolean(savedMac && prefs.signalingUrl)}
          onWakeOnLan={() => {
            if (targetDevice && savedMac) {
              void triggerWakeOnLan({ deviceName: targetDevice.deviceName, macAddress: savedMac });
            }
          }}
          onInput={(ev) => rtcRef.current?.sendInput(ev)}
          onControl={(msg) => rtcRef.current?.sendControl(msg)}
          onQualityChange={(preset) => rtcRef.current?.setQualityPreset(preset)}
          onSendFile={(file, targetDir) => void rtcRef.current?.sendFile(file, targetDir)}
          onCancelTransfer={() => rtcRef.current?.cancelActiveTransfer()}
          onResumeTransfer={() => rtcRef.current?.resumePausedUpload()}
          onRecordPrompt={(prompt) => setPrefs((cur) => pushCommandHistory(cur, prompt))}
          onDisconnect={disconnectSession}
        />
      </Suspense>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header
        className="sticky top-0 z-20 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 backdrop-blur-sm"
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
      >
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-2 px-3 sm:px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-slate-950 font-bold shadow-xs">
              <Smartphone className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-bold leading-tight">{t.appName}</div>
              <div className="flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                {signalingOnline ? (
                  <>
                    <Wifi className="h-3 w-3 shrink-0 text-[var(--emerald)]" />
                    <span className="truncate">{t.online}</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="h-3 w-3 shrink-0 text-[var(--amber)]" />
                    <span className="truncate">{t.offline}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => updatePrefs({ theme: prefs.theme === 'dark' ? 'light' : 'dark' })}
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] cursor-pointer"
              aria-label="Toggle theme"
            >
              {prefs.theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => updatePrefs({ locale: prefs.locale === 'en' ? 'bn' : 'en' })}
              className="flex h-11 min-w-11 items-center justify-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs font-semibold cursor-pointer"
            >
              <Languages className="h-4 w-4 shrink-0" />
              <span>{prefs.locale === 'en' ? 'বাংলা' : 'EN'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowSettingsModal(true)}
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] cursor-pointer"
              aria-label={t.settings}
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main
        className="mx-auto max-w-2xl px-3 sm:px-4 py-5 space-y-5"
        style={{ paddingBottom: 'max(24px, env(safe-area-inset-bottom))' }}
      >
        {swUpdateWorker && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-4 py-3 text-sm">
            <span className="font-medium text-[var(--text-primary)]">{t.newVersionAvailable}</span>
            <button
              type="button"
              onClick={() => {
                const reload = () => window.location.reload();
                if ('serviceWorker' in navigator) {
                  navigator.serviceWorker.addEventListener('controllerchange', reload, { once: true });
                }
                swUpdateWorker.postMessage({ type: 'SKIP_WAITING' });
                setSwUpdateWorker(null);
                window.setTimeout(reload, 1200);
              }}
              className="shrink-0 rounded-xl bg-[var(--accent)] px-3 py-1.5 text-xs font-bold text-slate-950 cursor-pointer"
            >
              {t.refreshNow}
            </button>
          </div>
        )}
        {serverInfo && serverInfo.protocolVersion < PROTOCOL_VERSION && (
          <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs font-medium text-amber-400">
            {t.serverOutdatedError} (Server V{serverInfo.protocolVersion}, Mobile V{PROTOCOL_VERSION})
          </div>
        )}
        {errorMsg && (
          <div className="rounded-2xl border border-red-500/35 bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">
            {errorMsg}
          </div>
        )}
        {noticeMsg && (
          <div className="rounded-2xl border border-emerald-500/35 bg-[var(--emerald-soft)] px-4 py-3 text-sm text-[var(--emerald)]">
            {noticeMsg}
          </div>
        )}

        {step === 'landing' && (
          <>
            <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-xs">
              <h1 className="text-lg font-bold tracking-tight">{t.enterPcId}</h1>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">{t.tagline}</p>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!isValidDeviceId(normalizedInput)) {
                    setErrorMsg('Enter a valid 9-digit PC ID');
                    return;
                  }
                  const match = nearby.find((d) => d.deviceId === normalizedInput);
                  void initiateConnect(
                    match || {
                      deviceId: normalizedInput,
                      deviceName: `PC ${formatDeviceId(normalizedInput)}`,
                    },
                  );
                }}
                className="mt-4 space-y-3"
              >
                <div className="flex w-full items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={pcIdInput}
                    onChange={(e) => {
                      const digits = normalizeDeviceId(e.target.value).replace(/\D/g, '').slice(0, 9);
                      if (digits.length <= 3) setPcIdInput(digits);
                      else if (digits.length <= 6) setPcIdInput(`${digits.slice(0, 3)} ${digits.slice(3)}`);
                      else setPcIdInput(`${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`);
                    }}
                    placeholder="123 456 789"
                    aria-label={t.enterPcId}
                    className="h-12 min-w-0 flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 sm:px-4 font-mono text-lg sm:text-xl font-bold tracking-wide sm:tracking-wider tabular-nums outline-none focus:border-[var(--accent)]"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const text = await navigator.clipboard.readText();
                        const digits = normalizeDeviceId(text).replace(/\D/g, '').slice(0, 9);
                        if (digits) setPcIdInput(formatDeviceId(digits));
                      } catch {}
                    }}
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] cursor-pointer"
                    aria-label={t.pasteId}
                    title={t.pasteId}
                  >
                    <ClipboardPaste className="h-5 w-5" />
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={!isValidDeviceId(normalizedInput)}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] text-sm font-bold text-slate-950 hover:bg-[var(--accent-hover)] disabled:bg-slate-200 disabled:text-slate-600 dark:disabled:bg-slate-800 dark:disabled:text-slate-400 cursor-pointer"
                >
                  <span>{t.connect}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            </section>

            {/* Nearby PCs on Wi-Fi */}
            {lanContext ? (
              <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold">{t.nearbyPcs}</h2>
                  <button
                    type="button"
                    onClick={() => void refreshNearby()}
                    className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] px-3 text-xs font-medium cursor-pointer"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${scanningNearby ? 'animate-spin' : ''}`} />
                    <span>{t.refresh}</span>
                  </button>
                </div>

                {nearby.length === 0 ? (
                  <p className="mt-3 text-sm text-[var(--text-muted)]">
                    {scanningNearby ? t.scanningLan : t.noNearbyPcs}
                  </p>
                ) : (
                  <div className="mt-3 space-y-2.5">
                    {nearby.map((pc) => (
                      <button
                        key={pc.deviceId}
                        type="button"
                        onClick={() => void initiateConnect(pc)}
                        className="flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 text-left hover:border-[var(--accent)] cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--emerald-soft)] text-[var(--emerald)]">
                            <Laptop className="h-5 w-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="truncate text-sm font-semibold">{pc.deviceName}</div>
                            <div className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                              {formatDeviceId(pc.deviceId)} • LAN
                            </div>
                          </div>
                        </div>
                        <span className="shrink-0 rounded-full bg-[var(--emerald-soft)] px-2.5 py-1 text-xs font-medium text-[var(--emerald)]">
                          {pc.busy ? t.busy : t.online}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            ) : (
              <section className="flex items-center gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 text-xs text-[var(--text-muted)]">
                <QrCode className="h-5 w-5 shrink-0 text-[var(--accent)]" />
                <span>{t.scanQrLanHint}</span>
              </section>
            )}

            {/* My PCs (Saved & Trusted) */}
            {prefs.savedPcs.length > 0 && (
              <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-xs">
                <h2 className="text-sm font-semibold">{t.recentTrustedPcs}</h2>
                <div className="mt-3 space-y-2.5">
                  {prefs.savedPcs.map((pc: SavedPc) => {
                    const isOnlineNearby = nearby.some((n) => n.deviceId === pc.deviceId);
                    return (
                      <div
                        key={pc.deviceId}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-semibold">{pc.deviceName}</span>
                            {pc.trustedKeyId && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                                {pc.isPrimary ? <Crown className="h-3 w-3" /> : <ShieldCheck className="h-3 w-3" />}
                                <span>{pc.isPrimary ? 'Primary' : 'Trusted'}</span>
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                            {formatDeviceId(pc.deviceId)}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {pc.macAddress && !isOnlineNearby && prefs.signalingUrl && (
                            <button
                              type="button"
                              onClick={() => void triggerWakeOnLan(pc)}
                              className="inline-flex h-11 items-center gap-1 rounded-xl border border-[var(--border-hairline)] px-3 text-xs font-medium cursor-pointer"
                            >
                              <Zap className="h-3.5 w-3.5 text-amber-500" />
                              <span>{t.wakeOnLan}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              const live = nearby.find((n) => n.deviceId === pc.deviceId);
                              void initiateConnect(
                                live || {
                                  deviceId: pc.deviceId,
                                  deviceName: pc.deviceName,
                                  macAddress: pc.macAddress,
                                },
                              );
                            }}
                            className="h-11 rounded-xl bg-[var(--accent)] px-4 text-xs font-bold text-slate-950 cursor-pointer"
                          >
                            {t.connect}
                          </button>
                          <button
                            type="button"
                            onClick={() => setPrefs((cur) => removeSavedPc(cur, pc.deviceId))}
                            className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                            aria-label={`Remove ${pc.deviceName}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </>
        )}

        {step === 'pin' && targetDevice && (
          <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 shadow-xs">
            <button
              type="button"
              onClick={() => setStep('landing')}
              className="inline-flex h-11 items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{t.back}</span>
            </button>

            <h2 className="mt-2 text-lg font-bold">{t.enterPinTitle}</h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              {targetDevice.deviceName} ({formatDeviceId(targetDevice.deviceId)}) •{' '}
              {activeRoute.toUpperCase()}
            </p>

            <form onSubmit={(e) => void handleSubmitPin(e)} className="mt-5 space-y-4">
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3.5 top-4 h-4 w-4 text-[var(--text-muted)]" />
                <input
                  type="password"
                  autoFocus
                  value={secretInput}
                  onChange={(e) => setSecretInput(e.target.value)}
                  placeholder={t.pinPlaceholder}
                  aria-label={t.enterPinTitle}
                  className="h-12 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pl-10 pr-4 text-base outline-none focus:border-[var(--accent)]"
                />
              </div>

              <label className="flex items-center gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer min-h-10">
                <input
                  type="checkbox"
                  checked={rememberDevice}
                  onChange={(e) => setRememberDevice(e.target.checked)}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
                <span>{t.rememberThisDevice}</span>
              </label>

              {lockoutSec > 0 && (
                <div className="text-xs font-medium text-amber-500">
                  Locked out — retry in {lockoutSec}s
                </div>
              )}

              <button
                type="submit"
                disabled={!secretInput.trim() || lockoutSec > 0}
                className="flex h-12 w-full items-center justify-center rounded-xl bg-[var(--accent)] text-sm font-bold text-slate-950 disabled:bg-slate-200 disabled:text-slate-600 dark:disabled:bg-slate-800 dark:disabled:text-slate-400 cursor-pointer"
              >
                {t.connect}
              </button>
            </form>
          </section>
        )}

        {step === 'waiting' && (
          <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center shadow-xs">
            <Loader2 className="mx-auto h-9 w-9 animate-spin text-[var(--accent)]" />
            <h2 className="mt-4 text-base font-semibold">{t.waitingApproval}</h2>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Click Allow on {targetDevice?.deviceName || 'your PC'} to start controlling it.
            </p>
            <button
              type="button"
              onClick={() => setStep('landing')}
              className="mt-6 h-11 rounded-xl border border-[var(--border-hairline)] px-5 text-sm font-medium cursor-pointer"
            >
              {t.cancel}
            </button>
          </section>
        )}
      </main>

      {showSettingsModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4 shadow-2xl">
            <h3 className="text-base font-semibold">{t.connectionSettings}</h3>
            <div>
              <label htmlFor="phone-client-name" className="text-xs font-medium text-[var(--text-muted)]">{t.thisPhoneName}</label>
              <input
                id="phone-client-name"
                value={clientNameDraft}
                onChange={(e) => setClientNameDraft(e.target.value)}
                className="mt-1 h-11 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm outline-none focus:border-[var(--accent)]"
              />
            </div>
            <div>
              <label htmlFor="phone-signaling-url" className="text-xs font-medium text-[var(--text-muted)]">
                {t.signalingServerUrl}
              </label>
              <input
                id="phone-signaling-url"
                value={sigUrlDraft}
                onChange={(e) => setSigUrlDraft(e.target.value)}
                placeholder="wss://signal.example.com"
                className="mt-1 h-11 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 font-mono text-xs outline-none focus:border-[var(--accent)]"
              />
            </div>
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs space-y-1">
              <div className="flex items-center justify-between text-[var(--text-muted)]">
                <span>{t.appVersionLabel}</span>
                <span className="font-mono text-[var(--text-primary)]">v{APP_VERSION}</span>
              </div>
              <div className="flex items-center justify-between text-[var(--text-muted)]">
                <span>{t.protocolVersionLabel}</span>
                <span className="font-mono text-[var(--text-primary)]">V{PROTOCOL_VERSION}</span>
              </div>
              <div className="flex items-center justify-between text-[var(--text-muted)]">
                <span>{t.serverProtocolLabel}</span>
                <span
                  className={`font-mono ${
                    serverInfo && serverInfo.protocolVersion < PROTOCOL_VERSION
                      ? 'text-amber-400'
                      : 'text-[var(--text-primary)]'
                  }`}
                >
                  {serverInfo
                    ? `V${serverInfo.protocolVersion} (${serverInfo.commit || serverInfo.appVersion})`
                    : '—'}
                </span>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="h-11 rounded-xl border border-[var(--border-hairline)] px-4 text-xs font-medium cursor-pointer"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  updatePrefs({
                    clientName: clientNameDraft.trim() || prefs.clientName,
                    signalingUrl: sigUrlDraft.trim(),
                  });
                  setShowSettingsModal(false);
                  void refreshNearby();
                }}
                className="h-11 rounded-xl bg-[var(--accent)] px-4 text-xs font-bold text-slate-950 cursor-pointer"
              >
                {t.saveReconnect}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
