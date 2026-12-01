import {
  bytesToHex,
  computeChallengeProof,
  deriveSecretVerifier,
  randomHex,
  SignalingMessageSchema,
  type IceServerConfig,
  type NearbyDevice,
  type PhoneViewport,
  type RouteMode,
  type SignalingMessage,
} from './shared/index.js';
import { isLanModeContext } from './storage.js';

export type AuthFlowCallbacks = {
  onNearbyDevices: (devices: NearbyDevice[]) => void;
  onChallenge: (challenge: Extract<SignalingMessage, { type: 'connect_challenge' }>) => void;
  onApprovalPending: () => void;
  onConnectResult: (res: Extract<SignalingMessage, { type: 'connect_result' }>) => void;
  onWebRtcAnswer: (msg: Extract<SignalingMessage, { type: 'webrtc_answer' }>) => void;
  onWebRtcIce: (msg: Extract<SignalingMessage, { type: 'webrtc_ice' }>) => void;
  onSessionEnd: (reason: string) => void;
  onStatusChange: (connected: boolean, activeEndpoint: string) => void;
  onError: (message: string, code?: string) => void;
};

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return bytesToHex(new Uint8Array(buf));
}

export function currentPhoneViewport(): PhoneViewport {
  const w = Math.max(240, Math.round(window.innerWidth));
  const h = Math.max(240, Math.round(window.innerHeight));
  return {
    width: w,
    height: h,
    dpr: Math.min(4, Math.max(1, window.devicePixelRatio || 1)),
    orientation: h >= w ? 'portrait' : 'landscape',
  };
}

export class SignalingClient {
  private ws: WebSocket | null = null;
  private endpointUrl = '';
  private currentChallenge: Extract<SignalingMessage, { type: 'connect_challenge' }> | null = null;
  private pendingRequestId: string | null = null;
  private intentionallyClosed = false;
  private reconnectTimer: number | null = null;
  private reconnectDelayMs = 1500;

  constructor(private readonly callbacks: AuthFlowCallbacks) {}

  getEndpointUrl(): string {
    return this.endpointUrl;
  }

  hasActiveChallenge(): boolean {
    return this.currentChallenge !== null;
  }

  async fetchNearbyHttp(signalingWsUrl: string): Promise<NearbyDevice[]> {
    if (!isLanModeContext() || !signalingWsUrl) return [];
    try {
      const httpBase = signalingWsUrl.replace(/^wss:/, 'https:').replace(/^ws:/, 'http:');
      if (window.location.protocol === 'https:' && httpBase.startsWith('http://')) {
        return [];
      }
      const res = await fetch(`${httpBase}/api/nearby`, { cache: 'no-store' });
      if (!res.ok) return [];
      const json = (await res.json()) as { devices?: NearbyDevice[] };
      return Array.isArray(json.devices) ? json.devices : [];
    } catch {
      return [];
    }
  }

  async sendWakeOnLan(signalingWsUrl: string, macAddress: string): Promise<boolean> {
    if (!signalingWsUrl) return false;
    try {
      const httpBase = signalingWsUrl.replace(/^wss:/, 'https:').replace(/^ws:/, 'http:');
      if (window.location.protocol === 'https:' && httpBase.startsWith('http://')) {
        return false;
      }
      const res = await fetch(`${httpBase}/api/wol`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ macAddress }),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  async connectEndpoint(wsUrl: string): Promise<void> {
    if (!wsUrl) {
      throw new Error('Signaling server URL is not configured');
    }
    if (window.location.protocol === 'https:' && wsUrl.startsWith('ws://')) {
      throw new Error('Insecure ws:// signaling is blocked on HTTPS pages; use wss://');
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.endpointUrl === wsUrl) {
      return;
    }
    this.clearReconnect();
    this.intentionallyClosed = false;
    this.closeSocketOnly();
    this.endpointUrl = wsUrl;

    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      this.ws = ws;
      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          ws.close();
          reject(new Error('Signaling connection timed out'));
        }
      }, 5000);

      ws.onopen = () => {
        window.clearTimeout(timer);
        this.reconnectDelayMs = 1500;
        this.callbacks.onStatusChange(true, wsUrl);
        if (!settled) {
          settled = true;
          resolve();
        }
      };

      ws.onerror = () => {
        window.clearTimeout(timer);
        this.callbacks.onStatusChange(false, wsUrl);
        if (!settled) {
          settled = true;
          reject(new Error('Failed to connect to signaling server'));
        }
      };

      ws.onclose = () => {
        window.clearTimeout(timer);
        this.callbacks.onStatusChange(false, wsUrl);
        if (!this.intentionallyClosed && this.endpointUrl) {
          this.scheduleReconnect();
        }
      };

      ws.onmessage = (ev) => {
        let raw: unknown;
        try {
          raw = JSON.parse(String(ev.data));
        } catch {
          return;
        }
        const parsed = SignalingMessageSchema.safeParse(raw);
        if (!parsed.success) return;
        const msg = parsed.data;
        switch (msg.type) {
          case 'nearby_devices':
            this.callbacks.onNearbyDevices(msg.devices);
            break;
          case 'connect_challenge':
            this.currentChallenge = msg;
            this.callbacks.onChallenge(msg);
            break;
          case 'connect_approval_pending':
            this.callbacks.onApprovalPending();
            break;
          case 'connect_result':
            this.callbacks.onConnectResult(msg);
            break;
          case 'webrtc_answer':
            this.callbacks.onWebRtcAnswer(msg);
            break;
          case 'webrtc_ice':
            this.callbacks.onWebRtcIce(msg);
            break;
          case 'session_end':
            this.callbacks.onSessionEnd(msg.reason || 'Session ended');
            break;
          case 'error':
            this.callbacks.onError(msg.message, msg.code);
            break;
          default:
            break;
        }
      };
    });
  }

  private scheduleReconnect(): void {
    this.clearReconnect();
    const targetUrl = this.endpointUrl;
    const delay = this.reconnectDelayMs;
    this.reconnectDelayMs = Math.min(15_000, Math.round(this.reconnectDelayMs * 1.5));
    this.reconnectTimer = window.setTimeout(() => {
      if (this.intentionallyClosed || !targetUrl) return;
      void this.connectEndpoint(targetUrl).catch(() => {});
    }, delay);
  }

  private clearReconnect(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private closeSocketOnly(): void {
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.onerror = null;
      this.ws.close();
      this.ws = null;
    }
  }

  /**
   * Auto-selects fastest signaling route: direct Wi-Fi LAN WebSocket ONLY in local HTTP LAN context,
   * otherwise connects over secure wss:// signaling server (never attempting ws:// on HTTPS).
   */
  async connectBestRoute(
    defaultSignalingUrl: string,
    lanCandidate?: { lanAddresses: string[]; lanPort: number },
  ): Promise<RouteMode> {
    if (isLanModeContext() && lanCandidate && lanCandidate.lanAddresses.length > 0) {
      for (const ip of lanCandidate.lanAddresses) {
        try {
          await this.connectEndpoint(`ws://${ip}:${lanCandidate.lanPort}`);
          return 'lan';
        } catch {
          // Try next LAN interface or fall back to signaling server
        }
      }
    }
    await this.connectEndpoint(defaultSignalingUrl);
    return 'p2p';
  }

  requestNearby(): void {
    if (!isLanModeContext()) return;
    this.send({ type: 'discover_nearby' });
  }

  startConnection(params: {
    targetDeviceId: string;
    clientId: string;
    clientName: string;
    trustedTokenId?: string;
  }): string {
    const requestId = `req_${randomHex(8)}`;
    this.pendingRequestId = requestId;
    this.currentChallenge = null;
    this.send({
      type: 'connect_request',
      requestId,
      targetDeviceId: params.targetDeviceId,
      clientId: params.clientId,
      clientName: params.clientName,
      trustedTokenId: params.trustedTokenId,
      viewport: currentPhoneViewport(),
    });
    return requestId;
  }

  async submitCredentials(params: {
    targetDeviceId: string;
    clientId: string;
    secret: string;
    trustedTokenId?: string;
    trustedTokenSecret?: string;
  }): Promise<void> {
    const challenge = this.currentChallenge;
    if (!challenge) {
      throw new Error('No active authentication challenge');
    }
    // Challenge nonces are single-use; clear immediately so retries fetch a fresh challenge
    this.currentChallenge = null;

    const sessionVerifier = await deriveSecretVerifier(params.secret || '', challenge.sessionSalt);
    const sessionProof = await computeChallengeProof(sessionVerifier, challenge.challengeNonce);

    let permanentProof: string | undefined;
    if (challenge.permanentSalt && params.secret) {
      const permVerifier = await deriveSecretVerifier(params.secret, challenge.permanentSalt);
      permanentProof = await computeChallengeProof(permVerifier, challenge.challengeNonce);
    }

    let trustedTokenProof: string | undefined;
    if (params.trustedTokenId && params.trustedTokenSecret) {
      const verifierHex = await sha256Hex(params.trustedTokenSecret);
      trustedTokenProof = await computeChallengeProof(verifierHex, challenge.challengeNonce);
    }

    this.send({
      type: 'connect_auth',
      requestId: challenge.requestId || this.pendingRequestId || `req_${randomHex(6)}`,
      targetDeviceId: params.targetDeviceId,
      clientId: params.clientId,
      sessionProof,
      permanentProof,
      trustedTokenProof,
      trustedTokenId: params.trustedTokenId,
      viewport: currentPhoneViewport(),
    });
  }

  sendOffer(params: {
    sessionToken: string;
    targetDeviceId: string;
    clientId: string;
    sdp: string;
  }): void {
    this.send({ type: 'webrtc_offer', ...params });
  }

  sendIce(params: {
    sessionToken: string;
    targetDeviceId: string;
    clientId: string;
    candidate: { candidate: string; sdpMid?: string | null; sdpMLineIndex?: number | null };
  }): void {
    this.send({
      type: 'webrtc_ice',
      sessionToken: params.sessionToken,
      targetDeviceId: params.targetDeviceId,
      clientId: params.clientId,
      fromRole: 'client',
      candidate: params.candidate,
    });
  }

  sendSessionEnd(
    sessionToken: string,
    targetDeviceId: string,
    clientId: string,
    reason = 'Client disconnected',
  ): void {
    this.send({
      type: 'session_end',
      sessionToken,
      targetDeviceId,
      clientId,
      reason,
    });
  }

  send(msg: SignalingMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  disconnect(): void {
    this.intentionallyClosed = true;
    this.clearReconnect();
    this.currentChallenge = null;
    this.closeSocketOnly();
  }
}

export type { IceServerConfig };
