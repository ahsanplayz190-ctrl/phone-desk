import { useMemo, useState } from 'react';
import {
  AppWindow,
  Bot,
  Code2,
  Maximize2,
  Minimize2,
  RefreshCw,
  Search,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import { TRANSLATIONS, type Locale } from '../shared/i18n.js';
import type { AppAdapterId, WindowAction, WindowInfo } from '../shared/index.js';

interface WindowsDrawerProps {
  open: boolean;
  locale: Locale;
  windows: WindowInfo[];
  activeWindowId?: string;
  onClose: () => void;
  onRefresh: () => void;
  onSelectWindow: (win: WindowInfo) => void;
  onWindowAction: (windowId: string, action: WindowAction, confirmed?: boolean) => void;
}

function AppIcon({ type }: { type?: AppAdapterId }) {
  switch (type) {
    case 'antigravity':
      return <Sparkles className="h-4 w-4 text-sky-400" />;
    case 'vscode':
      return <Code2 className="h-4 w-4 text-blue-400" />;
    case 'claude':
      return <Bot className="h-4 w-4 text-amber-400" />;
    case 'terminal':
      return <Terminal className="h-4 w-4 text-emerald-400" />;
    default:
      return <AppWindow className="h-4 w-4 text-slate-400" />;
  }
}

export function WindowsDrawer({
  open,
  locale,
  windows,
  activeWindowId,
  onClose,
  onRefresh,
  onSelectWindow,
  onWindowAction,
}: WindowsDrawerProps) {
  const t = TRANSLATIONS[locale];
  const [query, setQuery] = useState('');
  const [confirmCloseId, setConfirmCloseId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return windows;
    return windows.filter(
      (w) =>
        w.title.toLowerCase().includes(q) ||
        (w.appName || '').toLowerCase().includes(q) ||
        (w.processName || '').toLowerCase().includes(q),
    );
  }, [windows, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex bg-black/55 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t.openWindows}
    >
      <aside
        className="flex h-full w-[min(90vw,380px)] flex-col border-r border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xl"
        style={{
          paddingTop: 'max(12px, env(safe-area-inset-top))',
          paddingBottom: 'max(12px, env(safe-area-inset-bottom))',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-4 pb-3">
          <div className="min-w-0">
            <h2 className="text-base font-bold truncate">{t.openWindows}</h2>
            <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
              {windows.length} active
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onRefresh}
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] cursor-pointer"
              aria-label={t.refresh}
            >
              <RefreshCw className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] cursor-pointer"
              aria-label="Close drawer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Search */}
        <div className="px-4 py-3 border-b border-[var(--border-hairline)]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-[var(--text-muted)]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.searchWindows}
              className="h-11 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pl-9 pr-3 text-sm outline-none focus:border-[var(--accent)]"
            />
          </div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
          {filtered.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border-hairline)] p-6 text-center text-xs text-[var(--text-muted)]">
              {t.noWindowsOpen}
            </div>
          ) : (
            filtered.map((win) => {
              const isSelected = win.id === activeWindowId;
              const confirmingClose = confirmCloseId === win.id;
              return (
                <div
                  key={win.id}
                  className={`rounded-2xl border p-3 transition-colors ${
                    isSelected
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectWindow(win);
                      onClose();
                    }}
                    className="flex w-full items-start gap-3 text-left cursor-pointer"
                  >
                    {win.thumbnailDataUrl ? (
                      <img
                        src={win.thumbnailDataUrl}
                        alt=""
                        className="h-12 w-20 shrink-0 rounded-lg border border-[var(--border-hairline)] object-cover bg-black"
                      />
                    ) : (
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
                        <AppIcon type={win.appType} />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-[var(--accent)] truncate">
                          {win.appName || win.processName || 'App'}
                        </span>
                        {win.supportsAppMode && (
                          <span className="rounded-full bg-[var(--emerald-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--emerald)]">
                            App Mode
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 line-clamp-2 text-xs font-medium leading-snug">
                        {win.title}
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-[10px] text-[var(--text-muted)]">
                        <span>{win.minimized ? 'Minimized' : win.maximized ? 'Maximized' : 'Running'}</span>
                        {win.focused && <span className="text-[var(--emerald)] font-semibold">• Focused</span>}
                      </div>
                    </div>
                  </button>

                  {confirmingClose ? (
                    <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-red-500/35 bg-[var(--danger-soft)] px-3 py-2">
                      <span className="text-xs font-medium text-[var(--danger)]">
                        {t.confirmCloseWindow}
                      </span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmCloseId(null)}
                          className="h-9 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs cursor-pointer"
                        >
                          {t.cancel}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onWindowAction(win.id, 'close', true);
                            setConfirmCloseId(null);
                          }}
                          className="h-9 rounded-lg bg-[var(--danger)] px-2.5 text-xs font-semibold text-white cursor-pointer"
                        >
                          {t.closeWindow}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-2.5 flex items-center gap-1.5 border-t border-[var(--border-hairline)] pt-2">
                      <button
                        type="button"
                        onClick={() => onWindowAction(win.id, 'focus')}
                        className="flex-1 h-10 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] font-semibold cursor-pointer"
                      >
                        {t.focusWindow}
                      </button>
                      <button
                        type="button"
                        onClick={() => onWindowAction(win.id, win.minimized ? 'restore' : 'minimize')}
                        className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] cursor-pointer"
                        aria-label={t.minimizeWindow}
                        title={t.minimizeWindow}
                      >
                        <Minimize2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onWindowAction(win.id, win.maximized ? 'restore' : 'maximize')}
                        className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] cursor-pointer"
                        aria-label={t.maximizeWindow}
                        title={t.maximizeWindow}
                      >
                        <Maximize2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmCloseId(win.id)}
                        className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--danger)] cursor-pointer"
                        aria-label={t.closeWindow}
                        title={t.closeWindow}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
