import { randomHex } from './shared/identity.js';
import type { Locale } from './shared/i18n.js';

export interface SavedPc {
  deviceId: string;
  deviceName: string;
  trustedKeyId?: string;
  isPrimary?: boolean;
  trustedTokenId?: string;
  trustedTokenSecret?: string;
  macAddress?: string;
  lastLanHost?: string;
  lastConnectedAt: number;
}

export interface CommandSnippet {
  id: string;
  label: string;
  prompt: string;
}

export interface ClientPreferences {
  clientId: string;
  clientName: string;
  theme: 'dark' | 'light';
  locale: Locale;
  signalingUrl: string;
  savedPcs: SavedPc[];
  commandHistory: string[];
  commandSnippets: CommandSnippet[];
}

const DEFAULT_SNIPPETS: CommandSnippet[] = [
  { id: 'snip_explain', label: 'Explain code', prompt: 'Explain how this works step by step.' },
  { id: 'snip_fix', label: 'Fix errors', prompt: 'Find and fix any bugs or type errors in the current workspace.' },
  { id: 'snip_test', label: 'Run tests', prompt: 'Run the test suite and summarize the results.' },
  { id: 'snip_diff', label: 'Review changes', prompt: 'Review the current uncommitted git diff for issues.' },
];

const STORAGE_KEY = 'phonedesk_client_prefs_v1';

function detectDefaultClientName(): string {
  const ua = navigator.userAgent || '';
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua)) return 'iPad';
  if (/Android/i.test(ua)) return 'Android Phone';
  return 'Mobile Browser';
}

/**
 * Returns true when running over local HTTP/LAN (e.g. opened via desktop QR code or local dev).
 * On HTTPS (Vercel production), returns false so insecure ws:// / http:// LAN probing is never attempted.
 */
export function isLanModeContext(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.location.protocol === 'https:') return false;
  return true;
}

export function getEnvStunServers(): Array<{ urls: string[] }> {
  const raw = (import.meta.env?.VITE_STUN_URLS as string | undefined) || '';
  const urls = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (urls.length > 0) return [{ urls }];
  return [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
}

export function getDefaultSignalingUrl(): string {
  const envUrl = ((import.meta.env?.VITE_SIGNALING_URL as string | undefined) || '').trim();
  if (envUrl) {
    if (typeof window !== 'undefined' && window.location.protocol === 'https:' && envUrl.startsWith('ws://')) {
      return `wss://${envUrl.slice(5)}`;
    }
    return envUrl;
  }
  if (typeof window === 'undefined') return '';
  if (window.location.protocol === 'https:') {
    // Vercel HTTPS static deployments require an external wss:// signaling server via VITE_SIGNALING_URL
    return '';
  }
  const host = window.location.hostname || '127.0.0.1';
  if (window.location.port === '47890' || new URLSearchParams(window.location.search).get('lan') === '1') {
    return `ws://${window.location.host}`;
  }
  return `ws://${host}:8787`;
}

export function loadPrefs(): ClientPreferences {
  const fallbackSig = getDefaultSignalingUrl();
  const isHttps = typeof window !== 'undefined' && window.location.protocol === 'https:';
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ClientPreferences>;
      if (parsed.clientId) {
        let sig = parsed.signalingUrl || fallbackSig;
        if (isHttps && sig.startsWith('ws://')) {
          sig = fallbackSig;
        }
        return {
          clientId: parsed.clientId,
          clientName: parsed.clientName || detectDefaultClientName(),
          theme: parsed.theme === 'light' ? 'light' : 'dark',
          locale: parsed.locale === 'bn' ? 'bn' : 'en',
          signalingUrl: sig,
          savedPcs: Array.isArray(parsed.savedPcs) ? parsed.savedPcs : [],
          commandHistory: Array.isArray(parsed.commandHistory) ? parsed.commandHistory.slice(0, 30) : [],
          commandSnippets:
            Array.isArray(parsed.commandSnippets) && parsed.commandSnippets.length > 0
              ? parsed.commandSnippets
              : DEFAULT_SNIPPETS,
        };
      }
    }
  } catch {
    // Fallback to clean defaults
  }
  const fresh: ClientPreferences = {
    clientId: `mob_${randomHex(8)}`,
    clientName: detectDefaultClientName(),
    theme: 'dark',
    locale: 'en',
    signalingUrl: fallbackSig,
    savedPcs: [],
    commandHistory: [],
    commandSnippets: DEFAULT_SNIPPETS,
  };
  savePrefs(fresh);
  return fresh;
}

export function savePrefs(prefs: ClientPreferences): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore quota errors
  }
}

export function upsertSavedPc(prefs: ClientPreferences, pc: SavedPc): ClientPreferences {
  const nextList = [pc, ...prefs.savedPcs.filter((item) => item.deviceId !== pc.deviceId)].slice(0, 12);
  const next = { ...prefs, savedPcs: nextList };
  savePrefs(next);
  return next;
}

export function removeSavedPc(prefs: ClientPreferences, deviceId: string): ClientPreferences {
  const next = {
    ...prefs,
    savedPcs: prefs.savedPcs.filter((item) => item.deviceId !== deviceId),
  };
  savePrefs(next);
  return next;
}

export function pushCommandHistory(prefs: ClientPreferences, prompt: string): ClientPreferences {
  const clean = prompt.trim();
  if (!clean) return prefs;
  const nextHist = [clean, ...prefs.commandHistory.filter((h) => h !== clean)].slice(0, 30);
  const next = { ...prefs, commandHistory: nextHist };
  savePrefs(next);
  return next;
}
