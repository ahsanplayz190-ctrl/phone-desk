// AUTO-SYNCED FROM shared/src — do not edit directly; run `npm run sync:shared` from repo root.
import { z } from 'zod';
import {
  DevicePermissionsSchema,
  DisplayModeSchema,
  OrientationSchema,
  PhoneViewportSchema,
  QualityPresetSchema,
  SecondaryDisplayPositionSchema,
  SessionModeSchema,
} from './protocol.js';

export const SAFE_SHORTCUTS = [
  'alt_tab',
  'win_tab',
  'win_d',
  'ctrl_c',
  'ctrl_v',
  'ctrl_x',
  'ctrl_z',
  'ctrl_y',
  'ctrl_a',
  'ctrl_w',
  'ctrl_t',
  'ctrl_s',
  'alt_f4',
  'esc',
  'enter',
  'backspace',
  'del',
  'tab',
  'win',
] as const;

export const SafeShortcutSchema = z.enum(SAFE_SHORTCUTS);
export type SafeShortcut = z.infer<typeof SafeShortcutSchema>;

export const PowerActionTypeSchema = z.enum([
  'lock',
  'sleep',
  'restart',
  'shutdown',
  'hibernate',
  'signout',
  'cancel_shutdown',
]);
export type PowerActionType = z.infer<typeof PowerActionTypeSchema>;

export const AppAdapterIdSchema = z.enum([
  'antigravity',
  'vscode',
  'claude',
  'terminal',
  'generic',
]);
export type AppAdapterId = z.infer<typeof AppAdapterIdSchema>;

export const KeyModifiersSchema = z.object({
  ctrl: z.boolean().default(false),
  alt: z.boolean().default(false),
  shift: z.boolean().default(false),
  meta: z.boolean().default(false),
});

export const InputEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('mouse_move'),
    mode: z.enum(['absolute', 'relative']),
    x: z.number().min(-4096).max(4096),
    y: z.number().min(-4096).max(4096),
  }),
  z.object({
    type: z.literal('mouse_button'),
    button: z.enum(['left', 'right', 'middle']),
    action: z.enum(['down', 'up', 'click', 'dblclick']),
    x: z.number().min(0).max(1).optional(),
    y: z.number().min(0).max(1).optional(),
  }),
  z.object({
    type: z.literal('mouse_wheel'),
    dx: z.number().min(-2400).max(2400),
    dy: z.number().min(-2400).max(2400),
    x: z.number().min(0).max(1).optional(),
    y: z.number().min(0).max(1).optional(),
  }),
  z.object({
    type: z.literal('key_event'),
    key: z.string().min(1).max(32),
    code: z.string().min(1).max(32).optional(),
    action: z.enum(['down', 'up', 'press']),
    modifiers: KeyModifiersSchema.optional(),
  }),
  z.object({
    type: z.literal('text_input'),
    text: z.string().min(1).max(1024),
  }),
  z.object({
    type: z.literal('shortcut'),
    combo: SafeShortcutSchema,
  }),
]);
export type InputEvent = z.infer<typeof InputEventSchema>;

export const MonitorInfoSchema = z.object({
  id: z.string().max(64),
  name: z.string().max(80),
  width: z.number().int().min(1),
  height: z.number().int().min(1),
  x: z.number().int(),
  y: z.number().int(),
  primary: z.boolean(),
  scaleFactor: z.number().min(0.5).max(4),
  isVirtual: z.boolean().optional(),
});
export type MonitorInfo = z.infer<typeof MonitorInfoSchema>;

export const WindowInfoSchema = z.object({
  id: z.string().max(64),
  hwnd: z.number().int(),
  title: z.string().max(240),
  processName: z.string().max(120).optional(),
  appType: AppAdapterIdSchema.optional(),
  appName: z.string().max(80).optional(),
  supportsAppMode: z.boolean().optional(),
  width: z.number().int().min(0),
  height: z.number().int().min(0),
  minimized: z.boolean(),
  maximized: z.boolean().optional(),
  focused: z.boolean().optional(),
  thumbnailDataUrl: z.string().max(24_000).optional(),
});
export type WindowInfo = z.infer<typeof WindowInfoSchema>;

export const WindowActionSchema = z.enum(['focus', 'minimize', 'maximize', 'restore', 'close']);
export type WindowAction = z.infer<typeof WindowActionSchema>;

export const AppChatMessageSchema = z.object({
  id: z.string().max(80),
  role: z.enum(['user', 'assistant', 'system', 'tool']),
  content: z.string().max(40_000),
  timestamp: z.number().int(),
  streaming: z.boolean().optional(),
  codeLanguage: z.string().max(32).optional(),
});
export type AppChatMessage = z.infer<typeof AppChatMessageSchema>;

export const AppOptionItemSchema = z.object({
  id: z.string().max(64),
  label: z.string().max(80),
  kind: z.enum(['select', 'toggle', 'action']),
  value: z.union([z.string().max(120), z.boolean()]).optional(),
  choices: z
    .array(
      z.object({
        id: z.string().max(64),
        label: z.string().max(80),
      }),
    )
    .max(32)
    .optional(),
});
export type AppOptionItem = z.infer<typeof AppOptionItemSchema>;

export const AppApprovalRequestSchema = z.object({
  approvalId: z.string().max(80),
  title: z.string().max(160),
  description: z.string().max(1000),
  commandPreview: z.string().max(1000).optional(),
  riskLevel: z.enum(['low', 'medium', 'high']).optional(),
});
export type AppApprovalRequest = z.infer<typeof AppApprovalRequestSchema>;

export const AppChangedFileSchema = z.object({
  path: z.string().max(400),
  status: z.string().max(32),
  additions: z.number().int().min(0).optional(),
  deletions: z.number().int().min(0).optional(),
});
export type AppChangedFile = z.infer<typeof AppChangedFileSchema>;

export const AppStateSchema = z.object({
  type: z.literal('app_state'),
  windowId: z.string().max(64),
  windowTitle: z.string().max(240),
  adapterId: AppAdapterIdSchema,
  adapterName: z.string().max(80),
  channelUsed: z.enum(['api', 'cdp', 'uia', 'fallback']),
  degraded: z.boolean(),
  degradedReason: z.string().max(240).optional(),
  status: z.enum(['idle', 'working', 'waiting_approval', 'error']),
  currentModel: z.string().max(120).optional(),
  models: z.array(z.object({ id: z.string().max(120), label: z.string().max(120) })).max(50),
  options: z.array(AppOptionItemSchema).max(30),
  workspaceRoot: z.string().max(512).optional(),
  messages: z.array(AppChatMessageSchema).max(60),
  pendingApproval: AppApprovalRequestSchema.optional(),
  changedFiles: z.array(AppChangedFileSchema).max(100).optional(),
  terminalOptInRequired: z.boolean().optional(),
});
export type AppState = z.infer<typeof AppStateSchema>;

export const WorkspaceEntrySchema = z.object({
  name: z.string().max(255),
  path: z.string().max(512),
  kind: z.enum(['file', 'dir']),
  size: z.number().int().min(0).optional(),
  modifiedAt: z.number().int().optional(),
  hiddenSecret: z.boolean().optional(),
});
export type WorkspaceEntry = z.infer<typeof WorkspaceEntrySchema>;

export const SecondaryDisplayStatusSchema = z.object({
  type: z.literal('secondary_display_status'),
  active: z.boolean(),
  driverInstalled: z.boolean(),
  driverName: z.string().max(120).optional(),
  usingFallback: z.boolean(),
  fallbackReason: z.string().max(240).optional(),
  monitorId: z.string().max(64).optional(),
  width: z.number().int().min(1).optional(),
  height: z.number().int().min(1).optional(),
  orientation: OrientationSchema.optional(),
  position: SecondaryDisplayPositionSchema.optional(),
});
export type SecondaryDisplayStatus = z.infer<typeof SecondaryDisplayStatusSchema>;

export const SessionStatusSchema = z.object({
  type: z.literal('session_status'),
  sessionMode: SessionModeSchema.optional(),
  displayMode: DisplayModeSchema,
  activeMonitorId: z.string().max(64),
  activeWindowId: z.string().max(64).optional(),
  streamWidth: z.number().int().min(1),
  streamHeight: z.number().int().min(1),
  originalWidth: z.number().int().min(1),
  originalHeight: z.number().int().min(1),
  adaptationTier: z.enum([
    'exact-mode',
    'rotated-workarea',
    'viewport-crop',
    'window-focus',
    'secondary-display',
    'native',
  ]),
  audioEnabled: z.boolean(),
  qualityPreset: QualityPresetSchema,
  permissions: DevicePermissionsSchema.optional(),
  secondaryDisplay: SecondaryDisplayStatusSchema.omit({ type: true }).optional(),
});
export type SessionStatus = z.infer<typeof SessionStatusSchema>;

export const ControlMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('viewport_update'),
    viewport: PhoneViewportSchema,
  }),
  z.object({
    type: z.literal('session_mode_set'),
    mode: SessionModeSchema,
    windowId: z.string().max(64).optional(),
  }),
  z.object({
    type: z.literal('display_mode_set'),
    mode: DisplayModeSchema,
    monitorId: z.string().max(64).optional(),
    windowId: z.string().max(64).optional(),
    smartZoomCenter: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }).optional(),
    secondaryPosition: SecondaryDisplayPositionSchema.optional(),
    secondaryOrientation: OrientationSchema.optional(),
  }),
  z.object({ type: z.literal('secondary_display_install') }),
  SecondaryDisplayStatusSchema,
  z.object({ type: z.literal('monitors_request') }),
  z.object({
    type: z.literal('monitors_list'),
    monitors: z.array(MonitorInfoSchema),
    activeMonitorId: z.string().max(64),
  }),
  z.object({
    type: z.literal('windows_request'),
    includeThumbnails: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('windows_list'),
    windows: z.array(WindowInfoSchema),
    activeWindowId: z.string().max(64).optional(),
  }),
  z.object({
    type: z.literal('window_action'),
    windowId: z.string().max(64),
    action: WindowActionSchema,
    confirmed: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('window_action_result'),
    windowId: z.string().max(64),
    action: WindowActionSchema,
    ok: z.boolean(),
    message: z.string().max(200).optional(),
  }),
  z.object({
    type: z.literal('app_select'),
    windowId: z.string().max(64),
  }),
  z.object({
    type: z.literal('app_output_request'),
    windowId: z.string().max(64),
  }),
  z.object({
    type: z.literal('app_prompt_send'),
    windowId: z.string().max(64),
    prompt: z.string().min(1).max(16_000),
    attachments: z.array(z.string().max(512)).max(16).optional(),
  }),
  z.object({
    type: z.literal('app_stop_generation'),
    windowId: z.string().max(64),
  }),
  z.object({
    type: z.literal('app_model_select'),
    windowId: z.string().max(64),
    modelId: z.string().min(1).max(120),
  }),
  z.object({
    type: z.literal('app_option_set'),
    windowId: z.string().max(64),
    optionId: z.string().min(1).max(64),
    value: z.union([z.string().max(120), z.boolean()]),
  }),
  z.object({
    type: z.literal('app_approval_respond'),
    windowId: z.string().max(64),
    approvalId: z.string().min(1).max(80),
    approved: z.boolean(),
  }),
  AppStateSchema,
  z.object({
    type: z.literal('app_action_result'),
    action: z.string().max(64),
    ok: z.boolean(),
    message: z.string().max(240).optional(),
  }),
  z.object({
    type: z.literal('workspace_list_request'),
    windowId: z.string().max(64).optional(),
    dirPath: z.string().max(512).optional(),
    query: z.string().max(120).optional(),
  }),
  z.object({
    type: z.literal('workspace_list_result'),
    rootPath: z.string().max(512),
    currentPath: z.string().max(512),
    entries: z.array(WorkspaceEntrySchema).max(400),
    error: z.string().max(240).optional(),
  }),
  z.object({
    type: z.literal('workspace_file_read'),
    path: z.string().min(1).max(512),
  }),
  z.object({
    type: z.literal('workspace_file_content'),
    path: z.string().max(512),
    content: z.string().max(120_000),
    language: z.string().max(32),
    truncated: z.boolean(),
    writable: z.boolean(),
    error: z.string().max(240).optional(),
  }),
  z.object({
    type: z.literal('workspace_file_write'),
    path: z.string().min(1).max(512),
    content: z.string().max(120_000),
  }),
  z.object({
    type: z.literal('workspace_file_write_result'),
    path: z.string().max(512),
    ok: z.boolean(),
    message: z.string().max(240).optional(),
  }),
  z.object({
    type: z.literal('workspace_file_download'),
    path: z.string().min(1).max(512),
  }),
  z.object({
    type: z.literal('workspace_attach_file'),
    windowId: z.string().max(64),
    path: z.string().min(1).max(512),
  }),
  z.object({
    type: z.literal('workspace_diff_request'),
    path: z.string().min(1).max(512),
  }),
  z.object({
    type: z.literal('workspace_diff_result'),
    path: z.string().max(512),
    diff: z.string().max(100_000),
    error: z.string().max(240).optional(),
  }),
  z.object({
    type: z.literal('quality_preset_set'),
    preset: QualityPresetSchema,
  }),
  z.object({
    type: z.literal('audio_toggle'),
    enabled: z.boolean(),
  }),
  z.object({
    type: z.literal('clipboard_sync'),
    text: z.string().max(64 * 1024),
    timestamp: z.number().int(),
  }),
  z.object({
    type: z.literal('power_action'),
    action: PowerActionTypeSchema,
    confirmed: z.literal(true),
    delaySeconds: z.number().int().min(0).max(86400).optional(),
  }),
  z.object({
    type: z.literal('power_action_result'),
    action: PowerActionTypeSchema,
    ok: z.boolean(),
    message: z.string().max(240).optional(),
    scheduledAt: z.number().int().optional(),
    executeAt: z.number().int().optional(),
    wolHint: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('permission_denied'),
    action: z.string().max(64),
    message: z.string().max(240),
  }),
  SessionStatusSchema,
  z.object({
    type: z.literal('ping'),
    ts: z.number(),
  }),
  z.object({
    type: z.literal('pong'),
    ts: z.number(),
    serverTs: z.number(),
  }),
  z.object({
    type: z.literal('disconnect_notice'),
    reason: z.string().max(160),
  }),
]);
export type ControlMessage = z.infer<typeof ControlMessageSchema>;

export const FileControlMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('file_offer'),
    transferId: z.string().min(6).max(64),
    name: z.string().min(1).max(255),
    size: z.number().int().min(0).max(512 * 1024 * 1024),
    mimeType: z.string().max(128).default('application/octet-stream'),
    totalChunks: z.number().int().min(0).max(100_000),
    sha256: z.string().max(64).optional(),
    targetDir: z.string().max(512).optional(),
  }),
  z.object({
    type: z.literal('file_accept'),
    transferId: z.string().min(6).max(64),
    startChunk: z.number().int().min(0).max(100_000).default(0),
  }),
  z.object({
    type: z.literal('file_reject'),
    transferId: z.string().min(6).max(64),
    reason: z.string().max(160).optional(),
  }),
  z.object({
    type: z.literal('file_cancel'),
    transferId: z.string().min(6).max(64),
    reason: z.string().max(160).optional(),
  }),
  z.object({
    type: z.literal('file_resume'),
    transferId: z.string().min(6).max(64),
    nextChunk: z.number().int().min(0).max(100_000),
  }),
  z.object({
    type: z.literal('file_complete'),
    transferId: z.string().min(6).max(64),
    sha256: z.string().max(64).optional(),
  }),
  z.object({
    type: z.literal('file_error'),
    transferId: z.string().min(6).max(64),
    message: z.string().max(180),
  }),
]);
export type FileControlMessage = z.infer<typeof FileControlMessageSchema>;

export const FILE_CHUNK_SIZE = 32 * 1024;
export const MAX_TRANSFER_BYTES = 512 * 1024 * 1024;
