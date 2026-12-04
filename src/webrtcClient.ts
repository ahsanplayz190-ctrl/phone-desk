import {
  ControlMessageSchema,
  FILE_CHUNK_SIZE,
  FileControlMessageSchema,
  MAX_TRANSFER_BYTES,
  type ControlMessage,
  type IceServerConfig,
  type InputEvent,
  type QualityPreset,
  type RouteMode,
} from './shared/index.js';
import { getEnvStunServers } from './storage.js';

export interface RtcStatsSnapshot {
  rttMs: number;
  fps: number;
  bitrateMbps: number;
  codec: string;
  route: RouteMode;
  resolution: string;
}

export interface FileProgressState {
  transferId: string;
  name: string;
  progress: number;
  direction: 'up' | 'down';
  paused?: boolean;
}

export class WebRtcClient {
  private pc: RTCPeerConnection | null = null;
  private controlChannel: RTCDataChannel | null = null;
  private inputChannel: RTCDataChannel | null = null;
  private filesChannel: RTCDataChannel | null = null;
  private pendingIce: RTCIceCandidateInit[] = [];
  private pingTimer: number | null = null;
  private statsTimer: number | null = null;
  private lastBytesReceived = 0;
  private lastBytesTs = 0;
  private lastAppRttMs = 0;

  private activeUpload: {
    transferId: string;
    file: File;
    bytes: Uint8Array;
    totalChunks: number;
    nextChunk: number;
    cancelled: boolean;
    paused: boolean;
  } | null = null;

  private incomingTransfer: {
    transferId: string;
    name: string;
    size: number;
    totalChunks: number;
    chunks: Uint8Array[];
  } | null = null;

  constructor(
    private readonly callbacks: {
      onRemoteStream: (stream: MediaStream) => void;
      onConnectionState: (state: RTCPeerConnectionState) => void;
      onControlMessage: (msg: ControlMessage) => void;
      onStats: (stats: RtcStatsSnapshot) => void;
      onFileReceived: (file: { name: string; blob: Blob }) => void;
      onFileProgress: (info: FileProgressState | null) => void;
      onSendIce: (cand: { candidate: string; sdpMid?: string | null; sdpMLineIndex?: number | null }) => void;
    },
  ) {}

  async startOffer(iceServers: IceServerConfig[]): Promise<string> {
    this.close();

    const mergedIce = iceServers.length > 0 ? iceServers : getEnvStunServers();
    const pc = new RTCPeerConnection({ iceServers: mergedIce });
    this.pc = pc;

    const remoteStream = new MediaStream();
    pc.ontrack = (event) => {
      if (event.streams && event.streams[0]) {
        this.callbacks.onRemoteStream(event.streams[0]);
      } else {
        remoteStream.addTrack(event.track);
        this.callbacks.onRemoteStream(remoteStream);
      }
    };

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        this.callbacks.onSendIce({
          candidate: e.candidate.candidate,
          sdpMid: e.candidate.sdpMid,
          sdpMLineIndex: e.candidate.sdpMLineIndex,
        });
      }
    };

    pc.onconnectionstatechange = () => {
      this.callbacks.onConnectionState(pc.connectionState);
    };

    pc.addTransceiver('video', { direction: 'recvonly' });
    pc.addTransceiver('audio', { direction: 'recvonly' });

    try {
      const videoTransceiver = pc.getTransceivers().find((t) => t.receiver.track.kind === 'video');
      const caps = RTCRtpReceiver.getCapabilities?.('video');
      if (videoTransceiver && caps?.codecs && 'setCodecPreferences' in videoTransceiver) {
        const preferred = [...caps.codecs].sort((a, b) => {
          const score = (mime: string) => {
            const m = mime.toLowerCase();
            if (m.includes('h264')) return 0;
            if (m.includes('vp9')) return 1;
            if (m.includes('av1')) return 2;
            return 3;
          };
          return score(a.mimeType) - score(b.mimeType);
        });
        videoTransceiver.setCodecPreferences(preferred);
      }
    } catch {
      // Optional codec preference
    }

    this.controlChannel = pc.createDataChannel('control', { ordered: true });
    this.controlChannel.onmessage = (e) => this.handleControlPacket(e.data);
    this.controlChannel.onopen = () => {
      this.startTelemetry();
    };

    this.inputChannel = pc.createDataChannel('input', { ordered: true });
    this.filesChannel = pc.createDataChannel('files', { ordered: true });
    this.filesChannel.binaryType = 'arraybuffer';
    this.filesChannel.onmessage = (e) => this.handleFilePacket(e.data);

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    if (!offer.sdp) throw new Error('Failed to create WebRTC SDP offer');
    return offer.sdp;
  }

  async restartIce(): Promise<string | null> {
    if (!this.pc) return null;
    try {
      const offer = await this.pc.createOffer({ iceRestart: true });
      await this.pc.setLocalDescription(offer);
      return offer.sdp || null;
    } catch {
      return null;
    }
  }

  async handleAnswer(sdp: string): Promise<void> {
    if (!this.pc) return;
    await this.pc.setRemoteDescription({ type: 'answer', sdp });
    for (const c of this.pendingIce) {
      await this.pc.addIceCandidate(c).catch(() => {});
    }
    this.pendingIce = [];
  }

  async addIceCandidate(cand: RTCIceCandidateInit): Promise<void> {
    if (!this.pc) return;
    if (!this.pc.remoteDescription) {
      this.pendingIce.push(cand);
      return;
    }
    await this.pc.addIceCandidate(cand).catch(() => {});
  }

  sendInput(ev: InputEvent): void {
    if (this.inputChannel?.readyState === 'open') {
      this.inputChannel.send(JSON.stringify(ev));
    }
  }

  sendControl(msg: ControlMessage): void {
    if (this.controlChannel?.readyState === 'open') {
      this.controlChannel.send(JSON.stringify(msg));
    }
  }

  setQualityPreset(preset: QualityPreset): void {
    this.sendControl({ type: 'quality_preset_set', preset });
  }

  async sendFile(file: File, targetDir?: string): Promise<void> {
    const ch = this.filesChannel;
    if (!ch || ch.readyState !== 'open') return;
    if (file.size > MAX_TRANSFER_BYTES) return;
    const transferId = `up_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const totalChunks = Math.ceil(file.size / FILE_CHUNK_SIZE);
    const bytes = new Uint8Array(await file.arrayBuffer());

    this.activeUpload = {
      transferId,
      file,
      bytes,
      totalChunks,
      nextChunk: 0,
      cancelled: false,
      paused: false,
    };

    ch.send(
      JSON.stringify({
        type: 'file_offer',
        transferId,
        name: file.name,
        size: file.size,
        mimeType: file.type || 'application/octet-stream',
        totalChunks,
        ...(targetDir ? { targetDir } : {}),
      }),
    );

    await this.pumpUploadChunks();
  }

  private async pumpUploadChunks(): Promise<void> {
    const ch = this.filesChannel;
    const up = this.activeUpload;
    if (!ch || !up) return;

    while (up.nextChunk < up.totalChunks) {
      if (up.cancelled) {
        this.callbacks.onFileProgress(null);
        this.activeUpload = null;
        return;
      }
      if (up.paused || ch.readyState !== 'open') {
        up.paused = true;
        this.callbacks.onFileProgress({
          transferId: up.transferId,
          name: up.file.name,
          progress: Math.round((up.nextChunk / Math.max(1, up.totalChunks)) * 100),
          direction: 'up',
          paused: true,
        });
        return;
      }
      while (ch.bufferedAmount > 256 * 1024) {
        if (up.cancelled || up.paused) break;
        await new Promise((r) => setTimeout(r, 15));
      }
      if (up.cancelled || up.paused) continue;

      const start = up.nextChunk * FILE_CHUNK_SIZE;
      const slice = up.bytes.slice(start, Math.min(up.bytes.byteLength, start + FILE_CHUNK_SIZE));
      ch.send(slice.buffer);
      up.nextChunk += 1;
      this.callbacks.onFileProgress({
        transferId: up.transferId,
        name: up.file.name,
        progress: Math.round((up.nextChunk / Math.max(1, up.totalChunks)) * 100),
        direction: 'up',
      });
      // Yield every 4 chunks (128 KB) so mobile UI and Cancel remain responsive at 60fps
      if (up.nextChunk % 4 === 0) {
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    if (ch.readyState === 'open') {
      ch.send(JSON.stringify({ type: 'file_complete', transferId: up.transferId }));
    }
    this.activeUpload = null;
    this.callbacks.onFileProgress(null);
  }

  cancelActiveTransfer(): void {
    const ch = this.filesChannel;
    if (this.activeUpload) {
      const id = this.activeUpload.transferId;
      this.activeUpload.cancelled = true;
      if (ch?.readyState === 'open') {
        ch.send(JSON.stringify({ type: 'file_cancel', transferId: id, reason: 'Cancelled by user' }));
      }
      this.activeUpload = null;
    }
    if (this.incomingTransfer) {
      const id = this.incomingTransfer.transferId;
      if (ch?.readyState === 'open') {
        ch.send(JSON.stringify({ type: 'file_cancel', transferId: id, reason: 'Cancelled by user' }));
      }
      this.incomingTransfer = null;
    }
    this.callbacks.onFileProgress(null);
  }

  resumePausedUpload(): void {
    if (!this.activeUpload || !this.filesChannel || this.filesChannel.readyState !== 'open') return;
    this.activeUpload.paused = false;
    this.filesChannel.send(
      JSON.stringify({
        type: 'file_resume',
        transferId: this.activeUpload.transferId,
        nextChunk: this.activeUpload.nextChunk,
      }),
    );
    void this.pumpUploadChunks();
  }

  private handleControlPacket(raw: unknown): void {
    if (typeof raw !== 'string') return;
    try {
      const json = JSON.parse(raw);
      const parsed = ControlMessageSchema.safeParse(json);
      if (!parsed.success) return;
      const msg = parsed.data;
      if (msg.type === 'pong') {
        this.lastAppRttMs = Math.max(1, Math.round(performance.now() - msg.ts));
        return;
      }
      this.callbacks.onControlMessage(msg);
    } catch {
      // Ignore malformed packet
    }
  }

  private handleFilePacket(raw: unknown): void {
    if (typeof raw === 'string') {
      try {
        const parsed = FileControlMessageSchema.safeParse(JSON.parse(raw));
        if (!parsed.success) return;
        const msg = parsed.data;
        if (msg.type === 'file_offer') {
          if (msg.size < 0 || msg.size > MAX_TRANSFER_BYTES) {
            this.filesChannel?.send(
              JSON.stringify({
                type: 'file_reject',
                transferId: msg.transferId,
                reason: 'File exceeds limit',
              }),
            );
            return;
          }
          this.incomingTransfer = {
            transferId: msg.transferId,
            name: msg.name,
            size: msg.size,
            totalChunks: msg.totalChunks,
            chunks: [],
          };
          this.filesChannel?.send(
            JSON.stringify({ type: 'file_accept', transferId: msg.transferId, startChunk: 0 }),
          );
        } else if (msg.type === 'file_cancel') {
          if (this.incomingTransfer?.transferId === msg.transferId) {
            this.incomingTransfer = null;
            this.callbacks.onFileProgress(null);
          }
          if (this.activeUpload?.transferId === msg.transferId) {
            this.activeUpload.cancelled = true;
            this.callbacks.onFileProgress(null);
          }
        } else if (msg.type === 'file_resume' && this.activeUpload?.transferId === msg.transferId) {
          this.activeUpload.nextChunk = Math.min(msg.nextChunk, this.activeUpload.totalChunks);
          this.activeUpload.paused = false;
          void this.pumpUploadChunks();
        } else if (msg.type === 'file_complete' && this.incomingTransfer?.transferId === msg.transferId) {
          const parts = this.incomingTransfer.chunks.map((u) => u.buffer as ArrayBuffer);
          const blob = new Blob(parts, { type: 'application/octet-stream' });
          const name = this.incomingTransfer.name;
          this.incomingTransfer = null;
          this.callbacks.onFileReceived({ name, blob });
          this.callbacks.onFileProgress(null);
        }
      } catch {
        // Ignore invalid file packet
      }
      return;
    }

    if (raw instanceof ArrayBuffer && this.incomingTransfer) {
      this.incomingTransfer.chunks.push(new Uint8Array(raw));
      const got = this.incomingTransfer.chunks.reduce((a, b) => a + b.byteLength, 0);
      this.callbacks.onFileProgress({
        transferId: this.incomingTransfer.transferId,
        name: this.incomingTransfer.name,
        progress: Math.min(100, Math.round((got / Math.max(1, this.incomingTransfer.size)) * 100)),
        direction: 'down',
      });
    }
  }

  private startTelemetry(): void {
    if (this.pingTimer) window.clearInterval(this.pingTimer);
    if (this.statsTimer) window.clearInterval(this.statsTimer);

    this.pingTimer = window.setInterval(() => {
      this.sendControl({ type: 'ping', ts: performance.now() });
    }, 2000);

    this.statsTimer = window.setInterval(async () => {
      if (!this.pc) return;
      try {
        const report = await this.pc.getStats();
        let fps = 0;
        let bitrateMbps = 0;
        let rttMs = this.lastAppRttMs;
        let codec = '';
        let resolution = '';
        let route: RouteMode = 'p2p';
        let activePairId = '';
        const codecs = new Map<string, string>();
        const candidates = new Map<string, { candidateType?: string; address?: string }>();

        report.forEach((stat) => {
          if (stat.type === 'codec' && stat.mimeType?.startsWith('video/')) {
            codecs.set(stat.id, stat.mimeType.replace('video/', '').toUpperCase());
          }
          if (stat.type === 'remote-candidate' || stat.type === 'local-candidate') {
            candidates.set(stat.id, { candidateType: stat.candidateType, address: stat.address });
          }
          if (stat.type === 'transport' && stat.selectedCandidatePairId) {
            activePairId = stat.selectedCandidatePairId;
          }
          if (stat.type === 'inbound-rtp' && stat.kind === 'video') {
            fps = Math.round(stat.framesPerSecond || 0);
            if (stat.frameWidth && stat.frameHeight) {
              resolution = `${stat.frameWidth}×${stat.frameHeight}`;
            }
            if (stat.codecId && codecs.has(stat.codecId)) {
              codec = codecs.get(stat.codecId) || '';
            }
            const now = stat.timestamp;
            const bytes = stat.bytesReceived || 0;
            if (this.lastBytesTs > 0 && now > this.lastBytesTs) {
              const dtSec = (now - this.lastBytesTs) / 1000;
              bitrateMbps = Number((((bytes - this.lastBytesReceived) * 8) / dtSec / 1_000_000).toFixed(2));
            }
            this.lastBytesReceived = bytes;
            this.lastBytesTs = now;
          }
        });

        if (activePairId) {
          const pair = report.get(activePairId) as
            | { currentRoundTripTime?: number; remoteCandidateId?: string }
            | undefined;
          if (pair?.currentRoundTripTime) {
            rttMs = Math.round(pair.currentRoundTripTime * 1000);
          }
          if (pair?.remoteCandidateId) {
            const rc = candidates.get(pair.remoteCandidateId);
            if (rc?.candidateType === 'relay') route = 'relay';
            else if (rc?.candidateType === 'host') route = 'lan';
            else route = 'p2p';
          }
        }

        this.callbacks.onStats({ rttMs, fps, bitrateMbps, codec, route, resolution });
      } catch {
        // Ignore transient stats errors
      }
    }, 1000);
  }

  close(): void {
    if (this.pingTimer) window.clearInterval(this.pingTimer);
    if (this.statsTimer) window.clearInterval(this.statsTimer);
    this.pingTimer = null;
    this.statsTimer = null;
    this.pendingIce = [];
    this.incomingTransfer = null;
    this.activeUpload = null;
    this.lastBytesReceived = 0;
    this.lastBytesTs = 0;
    this.controlChannel?.close();
    this.inputChannel?.close();
    this.filesChannel?.close();
    this.controlChannel = null;
    this.inputChannel = null;
    this.filesChannel = null;
    this.pc?.close();
    this.pc = null;
  }
}
