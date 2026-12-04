// AUTO-SYNCED FROM shared/src — do not edit directly; run `npm run sync:shared` from repo root.
import { z } from 'zod';
import { DEVICE_ID_REGEX } from './identity.js';

export const DisplayModeSchema = z.enum([
  'fit-to-phone',
  'window-focus',
  'smart-zoom',
  'original',
  'secondary-display',
]);
export type DisplayMode = z.infer<typeof DisplayModeSchema>;

export const SessionModeSchema = z.enum(['normal', 'app']);
export type SessionMode = z.infer<typeof SessionModeSchema>;

export const SecondaryDisplayPositionSchema = z.enum(['left', 'right', 'above', 'below']);
export type SecondaryDisplayPosition = z.infer<typeof SecondaryDisplayPositionSchema>;

export const DevicePermissionsSchema = z.object({
  viewScreen: z.boolean().default(true),
  controlInput: z.boolean().default(true),
  powerActions: z.boolean().default(false),
  fileAccess: z.boolean().default(true),
  appMode: z.boolean().default(true),
  secondaryDisplay: z.boolean().default(true),
});
export type DevicePermissions = z.infer<typeof DevicePermissionsSchema>;

export const QualityPresetSchema = z.enum([
  'auto',
  'speed',
  'balanced',
  'quality',
]);
export type QualityPreset = z.infer<typeof QualityPresetSchema>;

export const OrientationSchema = z.enum(['portrait', 'landscape']);
export type Orientation = z.infer<typeof OrientationSchema>;

export const RouteModeSchema = z.enum(['lan', 'p2p', 'relay']);
export type RouteMode = z.infer<typeof RouteModeSchema>;

export const PhoneViewportSchema = z.object({
  width: z.number().int().min(240).max(4096),
  height: z.number().int().min(240).max(4096),
  dpr: z.number().min(0.5).max(6).default(1),
  orientation: OrientationSchema,
});
export type PhoneViewport = z.infer<typeof PhoneViewportSchema>;

export const IceServerConfigSchema = z.object({
  urls: z.union([z.string(), z.array(z.string())]),
  username: z.string().optional(),
  credential: z.string().optional(),
});
export type IceServerConfig = z.infer<typeof IceServerConfigSchema>;

export const HostCapabilitiesSchema = z.object({
  fitToPhone: z.boolean(),
  windowFocus: z.boolean(),
  smartZoom: z.boolean(),
  audio: z.boolean(),
  fileTransfer: z.boolean(),
  clipboard: z.boolean(),
  powerActions: z.boolean(),
  multiMonitor: z.boolean(),
  appMode: z.boolean().default(true),
  virtualDisplay: z.boolean().default(true),
  protocolVersion: z.number().int().min(1).default(1),
});
export type HostCapabilities = z.infer<typeof HostCapabilitiesSchema>;

export const NearbyDeviceSchema = z.object({
  deviceId: z.string().regex(DEVICE_ID_REGEX),
  deviceName: z.string().min(1).max(80),
  platform: z.enum(['windows', 'macos', 'linux']),
  lanAddresses: z.array(z.string().max(64)).max(16),
  lanPort: z.number().int().min(1).max(65535),
  online: z.boolean(),
  busy: z.boolean(),
  unattended: z.boolean(),
  macAddress: z.string().max(32).optional(),
  protocolVersion: z.number().int().min(1).optional(),
  lastSeenAt: z.number().int(),
});
export type NearbyDevice = z.infer<typeof NearbyDeviceSchema>;

export const RegisterDesktopMsgSchema = z.object({
  type: z.literal('register_desktop'),
  deviceId: z.string().regex(DEVICE_ID_REGEX),
  deviceName: z.string().min(1).max(80),
  platform: z.enum(['windows', 'macos', 'linux']).default('windows'),
  appVersion: z.string().min(1).max(32),
  protocolVersion: z.number().int().min(1).optional(),
  lanAddresses: z.array(z.string().max(64)).max(16),
  lanPort: z.number().int().min(1024).max(65535),
  macAddress: z.string().max(32).optional(),
  unattended: z.boolean().default(false),
  busy: z.boolean().default(false),
  capabilities: HostCapabilitiesSchema,
});

export const DesktopHeartbeatMsgSchema = z.object({
  type: z.literal('desktop_heartbeat'),
  deviceId: z.string().regex(DEVICE_ID_REGEX),
  lanAddresses: z.array(z.string().max(64)).max(16).optional(),
  lanPort: z.number().int().min(1024).max(65535).optional(),
  unattended: z.boolean().optional(),
  busy: z.boolean().optional(),
});

export const DiscoverNearbyMsgSchema = z.object({
  type: z.literal('discover_nearby'),
  subnetHint: z.string().max(64).optional(),
});

export const NearbyDevicesMsgSchema = z.object({
  type: z.literal('nearby_devices'),
  devices: z.array(NearbyDeviceSchema),
});

export const ConnectRequestMsgSchema = z.object({
  type: z.literal('connect_request'),
  requestId: z.string().min(8).max(64),
  targetDeviceId: z.string().regex(DEVICE_ID_REGEX),
  clientId: z.string().min(4).max(64),
  clientName: z.string().min(1).max(80),
  protocolVersion: z.number().int().min(1).optional(),
  trustedTokenId: z.string().max(64).optional(),
  trustedKeyId: z.string().max(64).optional(),
  publicKeySpki: z.string().max(512).optional(),
  viewport: PhoneViewportSchema,
});

export const ConnectChallengeMsgSchema = z.object({
  type: z.literal('connect_challenge'),
  requestId: z.string().min(8).max(64),
  targetDeviceId: z.string().regex(DEVICE_ID_REGEX),
  clientId: z.string().min(4).max(64),
  protocolVersion: z.number().int().min(1).optional(),
  challengeNonce: z.string().min(16).max(128),
  sessionSalt: z.string().min(16).max(128),
  permanentSalt: z.string().min(16).max(128).optional(),
  requiresApproval: z.boolean(),
  unattendedEnabled: z.boolean(),
  trustedTokenAccepted: z.boolean().default(false),
  trustedKeyAccepted: z.boolean().default(false),
});

export const ConnectAuthMsgSchema = z.object({
  type: z.literal('connect_auth'),
  requestId: z.string().min(8).max(64),
  targetDeviceId: z.string().regex(DEVICE_ID_REGEX),
  clientId: z.string().min(4).max(64),
  protocolVersion: z.number().int().min(1).optional(),
  sessionProof: z.string().min(32).max(128),
  permanentProof: z.string().min(32).max(128).optional(),
  trustedTokenProof: z.string().min(32).max(128).optional(),
  trustedTokenId: z.string().max(64).optional(),
  trustedKeyId: z.string().max(64).optional(),
  publicKeySpki: z.string().max(512).optional(),
  trustedSignature: z.string().max(512).optional(),
  rememberDevice: z.boolean().optional(),
  viewport: PhoneViewportSchema,
});

export const ConnectApprovalPendingMsgSchema = z.object({
  type: z.literal('connect_approval_pending'),
  requestId: z.string().min(8).max(64),
  clientId: z.string().min(4).max(64),
  targetDeviceId: z.string().regex(DEVICE_ID_REGEX),
});

export const ConnectResultMsgSchema = z.object({
  type: z.literal('connect_result'),
  requestId: z.string().min(8).max(64),
  clientId: z.string().min(4).max(64),
  targetDeviceId: z.string().regex(DEVICE_ID_REGEX),
  accepted: z.boolean(),
  protocolVersion: z.number().int().min(1).optional(),
  reason: z.string().max(240).optional(),
  lockoutRemainingMs: z.number().int().min(0).optional(),
  attemptsRemaining: z.number().int().min(0).optional(),
  sessionToken: z.string().max(256).optional(),
  expiresAt: z.number().int().optional(),
  trustedDeviceToken: z.object({
    id: z.string().max(64),
    secret: z.string().max(128),
  }).optional(),
  trustedDeviceRegistered: z.object({
    keyId: z.string().max(64),
    isPrimary: z.boolean(),
  }).optional(),
  permissions: DevicePermissionsSchema.optional(),
  iceServers: z.array(IceServerConfigSchema).optional(),
  routeHint: RouteModeSchema.optional(),
  hostCapabilities: HostCapabilitiesSchema.optional(),
  deviceName: z.string().max(80).optional(),
});

export const WebRtcOfferMsgSchema = z.object({
  type: z.literal('webrtc_offer'),
  sessionToken: z.string().min(16).max(256),
  targetDeviceId: z.string().regex(DEVICE_ID_REGEX),
  clientId: z.string().min(4).max(64),
  sdp: z.string().min(10).max(128_000),
});

export const WebRtcAnswerMsgSchema = z.object({
  type: z.literal('webrtc_answer'),
  sessionToken: z.string().min(16).max(256),
  targetDeviceId: z.string().regex(DEVICE_ID_REGEX),
  clientId: z.string().min(4).max(64),
  sdp: z.string().min(10).max(128_000),
});

export const WebRtcIceMsgSchema = z.object({
  type: z.literal('webrtc_ice'),
  sessionToken: z.string().min(16).max(256),
  targetDeviceId: z.string().regex(DEVICE_ID_REGEX),
  clientId: z.string().min(4).max(64),
  fromRole: z.enum(['desktop', 'client']),
  candidate: z.object({
    candidate: z.string().max(4096),
    sdpMid: z.string().max(64).nullable().optional(),
    sdpMLineIndex: z.number().int().min(0).max(32).nullable().optional(),
  }),
});

export const SessionEndMsgSchema = z.object({
  type: z.literal('session_end'),
  sessionToken: z.string().min(16).max(256),
  targetDeviceId: z.string().regex(DEVICE_ID_REGEX).optional(),
  clientId: z.string().max(64).optional(),
  reason: z.string().max(160).default('ended'),
});

export const SignalingErrorMsgSchema = z.object({
  type: z.literal('error'),
  code: z.string().max(64),
  message: z.string().max(240),
  requestId: z.string().max(64).optional(),
  retryAfterMs: z.number().int().min(0).optional(),
});

export const SignalingRegisteredMsgSchema = z.object({
  type: z.literal('registered'),
  deviceId: z.string().regex(DEVICE_ID_REGEX),
  serverTime: z.number().int(),
  protocolVersion: z.number().int().min(1).optional(),
  serverVersion: z.string().max(32).optional(),
  publicIpHint: z.string().max(64).optional(),
  iceServers: z.array(IceServerConfigSchema),
});

export const SignalingMessageSchema = z.discriminatedUnion('type', [
  RegisterDesktopMsgSchema,
  DesktopHeartbeatMsgSchema,
  DiscoverNearbyMsgSchema,
  NearbyDevicesMsgSchema,
  ConnectRequestMsgSchema,
  ConnectChallengeMsgSchema,
  ConnectAuthMsgSchema,
  ConnectApprovalPendingMsgSchema,
  ConnectResultMsgSchema,
  WebRtcOfferMsgSchema,
  WebRtcAnswerMsgSchema,
  WebRtcIceMsgSchema,
  SessionEndMsgSchema,
  SignalingErrorMsgSchema,
  SignalingRegisteredMsgSchema,
]);

export type SignalingMessage = z.infer<typeof SignalingMessageSchema>;
