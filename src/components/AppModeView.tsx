import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  AtSign,
  Bookmark,
  Check,
  ChevronDown,
  Copy,
  FolderCode,
  History,
  Loader2,
  Menu,
  MessageSquare,
  Monitor,
  Paperclip,
  Power,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  Square,
  Terminal,
  X,
} from 'lucide-react';
import { TRANSLATIONS, type Locale } from '../shared/i18n.js';
import type {
  AppOptionItem,
  AppState,
  ControlMessage,
  WorkspaceEntry,
} from '../shared/index.js';
import type { CommandSnippet } from '../storage';

const RichMessageText = lazy(() =>
  import('./CodeBlock').then((m) => ({ default: m.RichMessageText })),
);
const WorkspaceExplorer = lazy(() =>
  import('./WorkspaceExplorer').then((m) => ({ default: m.WorkspaceExplorer })),
);

interface AppModeViewProps {
  locale: Locale;
  deviceName: string;
  windowId?: string;
  appState: AppState | null;
  actionFeedback: string;
  commandHistory: string[];
  snippets: CommandSnippet[];
  workspaceList: {
    rootPath: string;
    currentPath: string;
    entries: WorkspaceEntry[];
    error?: string;
  } | null;
  workspaceFile: {
    path: string;
    content: string;
    language: string;
    truncated: boolean;
    writable: boolean;
    error?: string;
  } | null;
  workspaceDiff: { path: string; diff: string; error?: string } | null;
  onOpenWindows: () => void;
  onSwitchToNormal: () => void;
  onFallbackWindowFocus: (windowId: string) => void;
  onControl: (msg: ControlMessage) => void;
  onRecordPrompt: (prompt: string) => void;
  onUploadToWorkspace: (file: File, targetDir: string) => void;
  onDisconnect: () => void;
}

export function AppModeView({
  locale,
  deviceName,
  windowId,
  appState,
  actionFeedback,
  commandHistory,
  snippets,
  workspaceList,
  workspaceFile,
  workspaceDiff,
  onOpenWindows,
  onSwitchToNormal,
  onFallbackWindowFocus,
  onControl,
  onRecordPrompt,
  onUploadToWorkspace,
  onDisconnect,
}: AppModeViewProps) {
  const t = TRANSLATIONS[locale];
  const [subTab, setSubTab] = useState<'chat' | 'workspace'>('chat');
  const [promptInput, setPromptInput] = useState('');
  const [attachments, setAttachments] = useState<string[]>([]);
  const [sheet, setSheet] = useState<null | 'models' | 'options' | 'history' | 'snippets'>(null);
  const [activeOptionSelect, setActiveOptionSelect] = useState<AppOptionItem | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const targetWinId = appState?.windowId || windowId || '';

  useEffect(() => {
    if (targetWinId && !appState) {
      onControl({ type: 'app_select', windowId: targetWinId });
    }
  }, [targetWinId]);

  useEffect(() => {
    if (subTab === 'chat') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [appState?.messages.length, subTab]);

  const handleSend = (overrideText?: string) => {
    const raw = (overrideText ?? promptInput).trim();
    if (!raw || !targetWinId) return;
    onControl({
      type: 'app_prompt_send',
      windowId: targetWinId,
      prompt: raw,
      attachments: attachments.length > 0 ? attachments : undefined,
    });
    onRecordPrompt(raw);
    if (!overrideText) {
      setPromptInput('');
      setAttachments([]);
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
    }
  };

  const handleAttach = (filePath: string) => {
    setAttachments((prev) => (prev.includes(filePath) ? prev : [...prev, filePath]));
    if (targetWinId) {
      onControl({ type: 'workspace_attach_file', windowId: targetWinId, path: filePath });
    }
    setSubTab('chat');
  };

  const supportsWorkspace =
    appState?.adapterId === 'antigravity' ||
    appState?.adapterId === 'vscode' ||
    Boolean(appState?.workspaceRoot);

  return (
    <div className="flex h-[100dvh] w-full flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Top App Header */}
      <header
        className="shrink-0 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 pb-2.5"
        style={{ paddingTop: 'max(10px, env(safe-area-inset-top))' }}
      >
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onOpenWindows}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] cursor-pointer"
            aria-label={t.openWindows}
          >
            <Menu className="h-4 w-4" />
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-sm font-bold">
                {appState?.adapterName || deviceName}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  appState?.status === 'working'
                    ? 'bg-amber-500/15 text-amber-500'
                    : appState?.status === 'waiting_approval'
                      ? 'bg-red-500/15 text-red-500'
                      : 'bg-[var(--emerald-soft)] text-[var(--emerald)]'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    appState?.status === 'working'
                      ? 'bg-amber-500 animate-pulse'
                      : appState?.status === 'waiting_approval'
                        ? 'bg-red-500'
                        : 'bg-[var(--emerald)]'
                  }`}
                />
                <span>{appState?.status === 'working' ? t.working : t.idle}</span>
              </span>
            </div>
            <div className="truncate text-[11px] text-[var(--text-muted)]">
              {appState?.windowTitle || 'Select an open window from the drawer'}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onSwitchToNormal}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs font-semibold cursor-pointer"
              title={t.normalMode}
            >
              <Monitor className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span className="hidden xs:inline">{t.normalMode}</span>
            </button>
            <button
              type="button"
              onClick={onDisconnect}
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--danger)] text-white cursor-pointer"
              aria-label={t.disconnect}
            >
              <Power className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Sub-nav + Model & Options strip */}
        {targetWinId && (
          <div className="mt-2.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <div className="flex shrink-0 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setSubTab('chat')}
                className={`inline-flex h-9 items-center gap-1 rounded-lg px-2.5 cursor-pointer ${
                  subTab === 'chat' ? 'bg-[var(--accent)] text-slate-950' : 'text-[var(--text-muted)]'
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5" />
                <span>{t.chat}</span>
              </button>
              {supportsWorkspace && (
                <button
                  type="button"
                  onClick={() => setSubTab('workspace')}
                  className={`inline-flex h-9 items-center gap-1 rounded-lg px-2.5 cursor-pointer ${
                    subTab === 'workspace'
                      ? 'bg-[var(--accent)] text-slate-950'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  <FolderCode className="h-3.5 w-3.5" />
                  <span>{t.workspaceFiles}</span>
                </button>
              )}
            </div>

            {appState && appState.models.length > 0 && (
              <button
                type="button"
                onClick={() => setSheet('models')}
                className="inline-flex h-10 shrink-0 items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs font-medium cursor-pointer"
              >
                <span className="max-w-[110px] truncate">{appState.currentModel || t.model}</span>
                <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              </button>
            )}

            {appState && appState.options.length > 0 && (
              <button
                type="button"
                onClick={() => setSheet('options')}
                className="inline-flex h-10 shrink-0 items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs font-medium cursor-pointer"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>{t.options}</span>
              </button>
            )}
          </div>
        )}
      </header>

      {/* Main Content */}
      {!targetWinId ? (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 max-w-sm space-y-3">
            <Menu className="mx-auto h-8 w-8 text-[var(--accent)]" />
            <h2 className="text-base font-bold">{t.openWindows}</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Open the Windows drawer to pick Antigravity, VS Code, Claude, or a Terminal window.
            </p>
            <button
              type="button"
              onClick={onOpenWindows}
              className="h-11 w-full rounded-xl bg-[var(--accent)] text-xs font-bold text-slate-950 cursor-pointer"
            >
              {t.openWindows}
            </button>
          </div>
        </div>
      ) : subTab === 'workspace' ? (
        <div className="min-h-0 flex-1">
          <Suspense
            fallback={
              <div className="flex h-full items-center justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-[var(--accent)]" />
              </div>
            }
          >
            <WorkspaceExplorer
              locale={locale}
              windowId={targetWinId}
              listResult={workspaceList}
              fileContent={workspaceFile}
              diffResult={workspaceDiff}
              changedFiles={appState?.changedFiles}
              onControl={onControl}
              onAttachFile={handleAttach}
              onUploadToWorkspace={onUploadToWorkspace}
            />
          </Suspense>
        </div>
      ) : (
        <>
          <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3">
            {actionFeedback && (
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-secondary)]">
                {actionFeedback}
              </div>
            )}

            {appState?.degraded && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
                  <span className="text-[var(--text-primary)]">{t.fallbackBanner}</span>
                </div>
                <button
                  type="button"
                  onClick={() => onFallbackWindowFocus(targetWinId)}
                  className="h-9 shrink-0 rounded-xl bg-amber-500 px-3 text-xs font-bold text-slate-950 cursor-pointer"
                >
                  {t.switchToWindowFocus}
                </button>
              </div>
            )}

            {appState?.terminalOptInRequired && (
              <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs space-y-1">
                <div className="flex items-center gap-2 font-bold text-amber-400">
                  <Terminal className="h-4 w-4" />
                  <span>{t.terminalOptInTitle}</span>
                </div>
                <p className="text-[var(--text-secondary)]">{t.terminalOptInDesc}</p>
              </div>
            )}

            {appState?.pendingApproval && (
              <div className="rounded-2xl border border-red-500/40 bg-[var(--danger-soft)] p-3.5 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-bold text-[var(--danger)]">
                  <ShieldAlert className="h-4 w-4" />
                  <span>
                    {t.approvalRequired}: {appState.pendingApproval.title}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  {appState.pendingApproval.description}
                </p>
                {appState.pendingApproval.commandPreview && (
                  <pre className="overflow-x-auto rounded-lg bg-black/40 p-2 font-mono text-[11px]">
                    {appState.pendingApproval.commandPreview}
                  </pre>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onControl({
                        type: 'app_approval_respond',
                        windowId: targetWinId,
                        approvalId: appState.pendingApproval!.approvalId,
                        approved: false,
                      })
                    }
                    className="flex-1 h-10 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-semibold cursor-pointer"
                  >
                    {t.reject}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onControl({
                        type: 'app_approval_respond',
                        windowId: targetWinId,
                        approvalId: appState.pendingApproval!.approvalId,
                        approved: true,
                      })
                    }
                    className="flex-1 h-10 rounded-xl bg-[var(--emerald-btn)] text-xs font-bold text-white cursor-pointer"
                  >
                    {t.approve}
                  </button>
                </div>
              </div>
            )}

            {!appState ? (
              <div className="space-y-3 animate-pulse">
                <div className="h-16 w-4/5 rounded-2xl bg-[var(--bg-surface)]" />
                <div className="ml-auto h-12 w-2/3 rounded-2xl bg-[var(--accent-soft)]" />
                <div className="h-24 w-5/6 rounded-2xl bg-[var(--bg-surface)]" />
              </div>
            ) : appState.messages.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 text-center space-y-3">
                <p className="text-xs text-[var(--text-muted)]">
                  Send a prompt below to control <strong className="text-[var(--text-primary)]">{appState.adapterName}</strong> directly from your phone.
                </p>
                <div className="flex flex-wrap justify-center gap-1.5">
                  {snippets.slice(0, 4).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleSend(s.prompt)}
                      className="h-9 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs font-medium cursor-pointer"
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              appState.messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[92%] sm:max-w-[82%] rounded-2xl px-3.5 py-2.5 shadow-xs ${
                        isUser
                          ? 'bg-[var(--accent)] text-slate-950'
                          : 'border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                      }`}
                    >
                      <Suspense fallback={<div className="text-sm whitespace-pre-wrap">{msg.content}</div>}>
                        <RichMessageText
                          content={msg.content}
                          defaultLanguage={msg.codeLanguage}
                          copyLabel={t.copyCode}
                          copiedLabel={t.copied}
                        />
                      </Suspense>
                      {!isUser && (
                        <div className="mt-1.5 flex justify-end">
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(msg.content);
                                setCopiedId(msg.id);
                                window.setTimeout(() => setCopiedId(null), 1400);
                              } catch {}
                            }}
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                          >
                            {copiedId === msg.id ? (
                              <Check className="h-3 w-3 text-[var(--emerald)]" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            <span>{copiedId === msg.id ? t.copied : t.copyCode}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Bottom Chat Command Box */}
          <div
            className="shrink-0 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 pt-2"
            style={{ paddingBottom: 'max(10px, env(safe-area-inset-bottom))' }}
          >
            {attachments.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-1.5">
                {attachments.map((p) => (
                  <span
                    key={p}
                    className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-mono text-[var(--accent)]"
                  >
                    <AtSign className="h-3 w-3" />
                    <span className="max-w-[140px] truncate">{p.split(/[\\/]/).pop()}</span>
                    <button
                      type="button"
                      onClick={() => setAttachments((prev) => prev.filter((item) => item !== p))}
                      className="cursor-pointer"
                      aria-label="Remove attachment"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="flex items-end gap-2">
              <textarea
                ref={textareaRef}
                rows={1}
                dir="auto"
                value={promptInput}
                onChange={(e) => {
                  setPromptInput(e.target.value);
                  e.target.style.height = 'auto';
                  e.target.style.height = `${Math.min(140, e.target.scrollHeight)}px`;
                }}
                placeholder={t.typeCommand}
                className="min-h-11 max-h-36 flex-1 resize-none rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
              />

              {appState?.status === 'working' ? (
                <button
                  type="button"
                  onClick={() => onControl({ type: 'app_stop_generation', windowId: targetWinId })}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--danger)] text-white cursor-pointer"
                  aria-label={t.stop}
                >
                  <Square className="h-4 w-4 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!promptInput.trim() || Boolean(appState?.terminalOptInRequired)}
                  onClick={() => handleSend()}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent)] text-slate-950 disabled:opacity-40 cursor-pointer"
                  aria-label={t.send}
                >
                  <ArrowUp className="h-5 w-5" />
                </button>
              )}
            </div>

            <div className="mt-1.5 flex items-center gap-1 overflow-x-auto no-scrollbar text-[11px]">
              {supportsWorkspace && (
                <button
                  type="button"
                  onClick={() => setSubTab('workspace')}
                  className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl px-2.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                >
                  <Paperclip className="h-3.5 w-3.5" />
                  <span>{t.attachToPrompt}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSheet('history')}
                className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl px-2.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <History className="h-3.5 w-3.5" />
                <span>{t.commandHistory}</span>
              </button>
              <button
                type="button"
                onClick={() => setSheet('snippets')}
                className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl px-2.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <Bookmark className="h-3.5 w-3.5" />
                <span>{t.quickSnippets}</span>
              </button>
              {commandHistory[0] && (
                <button
                  type="button"
                  onClick={() => handleSend(commandHistory[0])}
                  className="ml-auto inline-flex h-9 shrink-0 items-center gap-1 rounded-xl px-2.5 text-[var(--accent)] font-medium hover:bg-[var(--bg-subtle)] cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{t.resendLast}</span>
                </button>
              )}
            </div>
          </div>
        </>
      )}

      {/* Bottom Sheets: Models / Options / History / Snippets */}
      {sheet && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-xs"
          onClick={() => {
            setSheet(null);
            setActiveOptionSelect(null);
          }}
        >
          <div
            className="w-full max-w-lg rounded-t-3xl border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 shadow-2xl space-y-3"
            style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold capitalize">
                {sheet === 'models'
                  ? t.model
                  : sheet === 'options'
                    ? t.options
                    : sheet === 'history'
                      ? t.commandHistory
                      : t.quickSnippets}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setSheet(null);
                  setActiveOptionSelect(null);
                }}
                aria-label="Close"
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--bg-canvas)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {sheet === 'models' && appState && (
              <div className="max-h-64 space-y-1.5 overflow-y-auto">
                {appState.models.map((m) => {
                  const active = appState.currentModel === m.label || appState.currentModel === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        onControl({ type: 'app_model_select', windowId: targetWinId, modelId: m.id });
                        setSheet(null);
                      }}
                      className={`flex h-12 w-full items-center justify-between rounded-xl border px-3.5 text-xs font-semibold cursor-pointer ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)]'
                      }`}
                    >
                      <span>{m.label}</span>
                      {active && <Check className="h-4 w-4" />}
                    </button>
                  );
                })}
              </div>
            )}

            {sheet === 'options' && appState && (
              <div className="max-h-64 space-y-2 overflow-y-auto">
                {activeOptionSelect?.choices ? (
                  <div className="space-y-1.5">
                    {activeOptionSelect.choices.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          onControl({
                            type: 'app_option_set',
                            windowId: targetWinId,
                            optionId: activeOptionSelect.id,
                            value: c.label,
                          });
                          setActiveOptionSelect(null);
                          setSheet(null);
                        }}
                        className="flex h-11 w-full items-center justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs font-medium cursor-pointer"
                      >
                        <span>{c.label}</span>
                        {activeOptionSelect.value === c.label && <Check className="h-4 w-4 text-[var(--accent)]" />}
                      </button>
                    ))}
                  </div>
                ) : (
                  appState.options.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        if (opt.kind === 'select') {
                          setActiveOptionSelect(opt);
                        } else if (opt.kind === 'toggle') {
                          onControl({
                            type: 'app_option_set',
                            windowId: targetWinId,
                            optionId: opt.id,
                            value: !Boolean(opt.value),
                          });
                          setSheet(null);
                        } else {
                          onControl({
                            type: 'app_option_set',
                            windowId: targetWinId,
                            optionId: opt.id,
                            value: true,
                          });
                          setSheet(null);
                        }
                      }}
                      className="flex h-12 w-full items-center justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 text-xs font-medium cursor-pointer"
                    >
                      <span>{opt.label}</span>
                      <span className="text-[var(--accent)] font-semibold">
                        {opt.kind === 'toggle' ? (opt.value ? 'ON' : 'OFF') : String(opt.value || 'Run')}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}

            {sheet === 'history' && (
              <div className="max-h-64 space-y-1.5 overflow-y-auto">
                {commandHistory.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-4 text-center">No prompt history yet.</p>
                ) : (
                  commandHistory.map((h, i) => (
                    <button
                      key={`${i}-${h.slice(0, 12)}`}
                      type="button"
                      onClick={() => {
                        setPromptInput(h);
                        setSheet(null);
                      }}
                      className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-left text-xs line-clamp-2 cursor-pointer"
                    >
                      {h}
                    </button>
                  ))
                )}
              </div>
            )}

            {sheet === 'snippets' && (
              <div className="max-h-64 space-y-1.5 overflow-y-auto">
                {snippets.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setPromptInput(s.prompt);
                      setSheet(null);
                    }}
                    className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-left cursor-pointer"
                  >
                    <div className="text-xs font-semibold">{s.label}</div>
                    <div className="mt-0.5 text-[11px] text-[var(--text-muted)] line-clamp-1">
                      {s.prompt}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
