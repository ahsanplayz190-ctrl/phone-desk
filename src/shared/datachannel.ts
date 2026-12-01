// AUTO-SYNCED FROM shared/src — do not edit directly; run `npm run sync:shared` from repo root.
import { z } from 'zod';
import {
  DisplayModeSchema,
  PhoneViewportSchema,
  QualityPresetSchema,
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
]);
export type PowerActionType = z.infer<typeof PowerActionTypeSchema>;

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
});
export type MonitorInfo = z.infer<typeof MonitorInfoSchema>;

export const WindowInfoSchema = z.object({
  id: z.string().max(64),
  hwnd: z.number().int(),
  title: z.string().max(240),
  processName: z.string().max(120).optional(),
  width: z.number().int().min(0),
  height: z.number().int().min(0),
  minimized: z.boolean(),
});
export type WindowInfo = z.infer<typeof WindowInfoSchema>;

export const SessionStatusSchema = z.object({
  type: z.literal('session_status'),
  displayMode: DisplayModeSchema,
  activeMonitorId: z.string().max(64),
  activeWindowId: z.string().max(64).optional(),
  streamWidth: z.number().int().min(1),
  streamHeight: z.number().int().min(1),
  originalWidth: z.number().int().min(1),
  originalHeight: z.number().int().min(1),
  adaptationTier: z.enum(['exact-mode', 'rotated-workarea', 'viewport-crop', 'window-focus', 'native']),
  audioEnabled: z.boolean(),
  qualityPreset: QualityPresetSchema,
});
export type SessionStatus = z.infer<typeof SessionStatusSchema>;

export const ControlMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('viewport_update'),
    viewport: PhoneViewportSchema,
  }),
  z.object({
    type: z.literal('display_mode_set'),
    mode: DisplayModeSchema,
    monitorId: z.string().max(64).optional(),
    windowId: z.string().max(64).optional(),
    smartZoomCenter: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }).optional(),
  }),
  z.object({ type: z.literal('monitors_request') }),
  z.object({
    type: z.literal('monitors_list'),
    monitors: z.array(MonitorInfoSchema),
    activeMonitorId: z.string().max(64),
  }),
  z.object({ type: z.literal('windows_request') }),
  z.object({
    type: z.literal('windows_list'),
    windows: z.array(WindowInfoSchema),
    activeWindowId: z.string().max(64).optional(),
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
  }),
  z.object({
    type: z.literal('power_action_result'),
    action: PowerActionTypeSchema,
    ok: z.boolean(),
    message: z.string().max(180).optional(),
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
