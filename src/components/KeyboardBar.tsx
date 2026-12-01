import { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CornerDownLeft,
  Delete,
  Keyboard,
  X,
} from 'lucide-react';
import type { InputEvent, SafeShortcut } from '../shared/index.js';

interface KeyboardBarProps {
  visible: boolean;
  onClose: () => void;
  onInput: (ev: InputEvent) => void;
}

export function KeyboardBar({ visible, onClose, onInput }: KeyboardBarProps) {
  const hiddenInputRef = useRef<HTMLInputElement | null>(null);
  const [mods, setMods] = useState({ ctrl: false, alt: false, shift: false, meta: false });
  const [showFnRow, setShowFnRow] = useState(false);

  const toggleMod = (k: keyof typeof mods) => {
    setMods((prev) => ({ ...prev, [k]: !prev[k] }));
  };

  const clearMods = () => setMods({ ctrl: false, alt: false, shift: false, meta: false });

  const focusPhoneKeyboard = () => {
    hiddenInputRef.current?.focus();
  };

  const sendKey = (key: string) => {
    onInput({ type: 'key_event', key, action: 'press', modifiers: mods });
    if (mods.ctrl || mods.alt || mods.shift || mods.meta) {
      clearMods();
    }
  };

  const sendShortcut = (combo: SafeShortcut) => {
    onInput({ type: 'shortcut', combo });
    clearMods();
  };

  if (!visible) return null;

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-40 border-t border-white/15 bg-zinc-950/95 px-2.5 pt-2 text-white backdrop-blur-md"
      style={{ paddingBottom: 'max(10px, env(safe-area-inset-bottom))' }}
    >
      {/* Hidden input that summons the native phone IME keyboard */}
      <input
        ref={hiddenInputRef}
        type="text"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        aria-label="Remote keyboard input"
        className="sr-only"
        onChange={(e) => {
          const val = e.target.value;
          if (!val) return;
          if (mods.ctrl || mods.alt || mods.meta) {
            const ch = val.slice(-1);
            onInput({ type: 'key_event', key: ch, action: 'press', modifiers: mods });
            clearMods();
          } else {
            onInput({ type: 'text_input', text: val });
          }
          e.target.value = '';
        }}
        onKeyDown={(e) => {
          if (e.key === 'Backspace' || e.key === 'Enter' || e.key === 'Tab' || e.key === 'Escape') {
            e.preventDefault();
            sendKey(e.key);
          }
        }}
      />

      {/* Row 1: Sticky modifiers + Native Phone Keyboard Trigger */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1.5 no-scrollbar">
        <button
          type="button"
          onClick={focusPhoneKeyboard}
          className="flex h-11 shrink-0 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white cursor-pointer"
        >
          <Keyboard className="h-3.5 w-3.5" />
          <span>Type</span>
        </button>

        {(
          [
            { k: 'ctrl', label: 'Ctrl' },
            { k: 'alt', label: 'Alt' },
            { k: 'shift', label: 'Shift' },
            { k: 'meta', label: 'Win' },
          ] as const
        ).map((m) => (
          <button
            key={m.k}
            type="button"
            onClick={() => toggleMod(m.k)}
            className={`h-11 min-w-11 shrink-0 rounded-lg border px-2.5 text-xs font-semibold cursor-pointer ${
              mods[m.k]
                ? 'border-blue-400 bg-blue-600 text-white'
                : 'border-white/15 bg-white/10 text-zinc-200'
            }`}
          >
            {m.label}
          </button>
        ))}

        <button
          type="button"
          onClick={() => setShowFnRow((v) => !v)}
          className={`h-11 min-w-11 shrink-0 rounded-lg border px-2.5 text-xs font-medium cursor-pointer ${
            showFnRow ? 'border-blue-400 bg-blue-600/30' : 'border-white/15 bg-white/10'
          }`}
        >
          F1–F12
        </button>

        <button
          type="button"
          onClick={onClose}
          className="ml-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 cursor-pointer"
          aria-label="Close keyboard bar"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Optional F1-F12 row */}
      {showFnRow && (
        <div className="flex items-center gap-1 overflow-x-auto pb-1.5">
          {Array.from({ length: 12 }, (_, idx) => `F${idx + 1}`).map((fn) => (
            <button
              key={fn}
              type="button"
              onClick={() => sendKey(fn)}
              className="h-11 min-w-11 shrink-0 rounded-md border border-white/15 bg-white/10 px-2.5 text-xs font-mono cursor-pointer"
            >
              {fn}
            </button>
          ))}
        </div>
      )}

      {/* Row 2: Special keys, arrows, and fast shortcuts */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
        <button
          type="button"
          onClick={() => sendKey('Escape')}
          className="h-11 min-w-11 shrink-0 rounded-lg border border-white/15 bg-white/10 px-2.5 text-xs font-medium cursor-pointer"
        >
          Esc
        </button>
        <button
          type="button"
          onClick={() => sendKey('Tab')}
          className="h-11 min-w-11 shrink-0 rounded-lg border border-white/15 bg-white/10 px-2.5 text-xs font-medium cursor-pointer"
        >
          Tab
        </button>
        <button
          type="button"
          onClick={() => sendKey('Backspace')}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 cursor-pointer"
          aria-label="Backspace"
        >
          <Delete className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => sendKey('Delete')}
          className="h-11 min-w-11 shrink-0 rounded-lg border border-white/15 bg-white/10 px-2.5 text-xs font-medium cursor-pointer"
        >
          Del
        </button>
        <button
          type="button"
          onClick={() => sendKey('Enter')}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 cursor-pointer"
          aria-label="Enter"
        >
          <CornerDownLeft className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => sendKey('ArrowLeft')}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 cursor-pointer"
          aria-label="Arrow Left"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => sendKey('ArrowUp')}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 cursor-pointer"
          aria-label="Arrow Up"
        >
          <ArrowUp className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => sendKey('ArrowDown')}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 cursor-pointer"
          aria-label="Arrow Down"
        >
          <ArrowDown className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => sendKey('ArrowRight')}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 cursor-pointer"
          aria-label="Arrow Right"
        >
          <ArrowRight className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => sendShortcut('alt_tab')}
          className="h-11 shrink-0 rounded-lg border border-white/15 bg-white/10 px-2.5 text-xs font-medium cursor-pointer"
        >
          Alt+Tab
        </button>
        <button
          type="button"
          onClick={() => sendShortcut('win_d')}
          className="h-11 shrink-0 rounded-lg border border-white/15 bg-white/10 px-2.5 text-xs font-medium cursor-pointer"
        >
          Win+D
        </button>
        <button
          type="button"
          onClick={() => sendShortcut('ctrl_c')}
          className="h-11 shrink-0 rounded-lg border border-white/15 bg-white/10 px-2.5 text-xs font-medium cursor-pointer"
        >
          Ctrl+C
        </button>
        <button
          type="button"
          onClick={() => sendShortcut('ctrl_v')}
          className="h-11 shrink-0 rounded-lg border border-white/15 bg-white/10 px-2.5 text-xs font-medium cursor-pointer"
        >
          Ctrl+V
        </button>
        <button
          type="button"
          onClick={() => sendShortcut('ctrl_z')}
          className="h-11 shrink-0 rounded-lg border border-white/15 bg-white/10 px-2.5 text-xs font-medium cursor-pointer"
        >
          Ctrl+Z
        </button>
      </div>
    </div>
  );
}
