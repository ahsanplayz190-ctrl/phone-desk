import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  AtSign,
  Download,
  FileCode2,
  FileDiff,
  Folder,
  FolderUp,
  Pencil,
  Save,
  Search,
  Shield,
} from 'lucide-react';
import { TRANSLATIONS, type Locale } from '../shared/i18n.js';
import type { AppChangedFile, ControlMessage, WorkspaceEntry } from '../shared/index.js';
import { CodeBlock } from './CodeBlock';

interface WorkspaceExplorerProps {
  locale: Locale;
  windowId: string;
  listResult: {
    rootPath: string;
    currentPath: string;
    entries: WorkspaceEntry[];
    error?: string;
  } | null;
  fileContent: {
    path: string;
    content: string;
    language: string;
    truncated: boolean;
    writable: boolean;
    error?: string;
  } | null;
  diffResult: { path: string; diff: string; error?: string } | null;
  changedFiles?: AppChangedFile[];
  onControl: (msg: ControlMessage) => void;
  onAttachFile: (path: string) => void;
  onUploadToWorkspace: (file: File, targetDir: string) => void;
}

export function WorkspaceExplorer({
  locale,
  windowId,
  listResult,
  fileContent,
  diffResult,
  changedFiles = [],
  onControl,
  onAttachFile,
  onUploadToWorkspace,
}: WorkspaceExplorerProps) {
  const t = TRANSLATIONS[locale];
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<'tree' | 'changes'>('tree');
  const [openFilePath, setOpenFilePath] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [editDraft, setEditDraft] = useState('');
  const [showDiff, setShowDiff] = useState(false);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    onControl({ type: 'workspace_list_request', windowId });
  }, [windowId]);

  useEffect(() => {
    if (fileContent && fileContent.path === openFilePath) {
      setEditDraft(fileContent.content);
      setEditing(false);
    }
  }, [fileContent, openFilePath]);

  const navigateUp = () => {
    if (!listResult?.currentPath || !listResult.rootPath) return;
    if (listResult.currentPath.toLowerCase() === listResult.rootPath.toLowerCase()) return;
    const sep = listResult.currentPath.includes('\\') ? '\\' : '/';
    const parts = listResult.currentPath.split(sep);
    parts.pop();
    const parent = parts.join(sep) || listResult.rootPath;
    onControl({ type: 'workspace_list_request', windowId, dirPath: parent });
  };

  if (openFilePath) {
    const activeContent = fileContent?.path === openFilePath ? fileContent : null;
    return (
      <div className="flex h-full flex-col">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2">
          <button
            type="button"
            onClick={() => {
              setOpenFilePath(null);
              setShowDiff(false);
              setEditing(false);
            }}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] px-3 text-xs font-medium cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{t.back}</span>
          </button>

          <div className="min-w-0 flex-1 px-1">
            <div className="truncate font-mono text-xs font-semibold">
              {openFilePath.split(/[\\/]/).pop()}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onAttachFile(openFilePath)}
              className="inline-flex h-10 items-center gap-1 rounded-xl bg-[var(--accent)] px-3 text-xs font-semibold text-slate-950 cursor-pointer"
            >
              <AtSign className="h-3.5 w-3.5" />
              <span>{t.attachToPrompt}</span>
            </button>
            <button
              type="button"
              onClick={() => onControl({ type: 'workspace_file_download', path: openFilePath })}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] cursor-pointer"
              aria-label={t.downloadToPhone}
              title={t.downloadToPhone}
            >
              <Download className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !showDiff;
                setShowDiff(next);
                if (next) onControl({ type: 'workspace_diff_request', path: openFilePath });
              }}
              className={`flex h-10 w-10 items-center justify-center rounded-xl border cursor-pointer ${
                showDiff
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)]'
              }`}
              aria-label="Diff"
              title="Git Diff"
            >
              <FileDiff className="h-4 w-4" />
            </button>
            {activeContent?.writable && !showDiff && (
              <button
                type="button"
                onClick={() => {
                  if (editing) {
                    onControl({ type: 'workspace_file_write', path: openFilePath, content: editDraft });
                    setEditing(false);
                  } else {
                    setEditing(true);
                  }
                }}
                className="inline-flex h-10 items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs font-medium cursor-pointer"
              >
                {editing ? <Save className="h-3.5 w-3.5 text-[var(--emerald)]" /> : <Pencil className="h-3.5 w-3.5" />}
                <span>{editing ? t.saveChanges : t.editFile}</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3">
          {!activeContent ? (
            <div className="space-y-2 animate-pulse">
              <div className="h-4 w-2/3 rounded bg-[var(--bg-subtle)]" />
              <div className="h-32 w-full rounded-xl bg-[var(--bg-subtle)]" />
            </div>
          ) : activeContent.error ? (
            <div className="rounded-xl border border-red-500/30 bg-[var(--danger-soft)] p-4 text-xs text-[var(--danger)]">
              {activeContent.error}
            </div>
          ) : showDiff ? (
            <CodeBlock
              code={diffResult?.path === openFilePath ? diffResult.diff : 'Loading diff…'}
              language="diff"
              copyLabel={t.copyCode}
              copiedLabel={t.copied}
            />
          ) : editing ? (
            <textarea
              value={editDraft}
              onChange={(e) => setEditDraft(e.target.value)}
              className="h-full min-h-[340px] w-full rounded-xl border border-[var(--border-hairline)] bg-slate-950 p-3 font-mono text-xs text-slate-100 outline-none focus:border-[var(--accent)]"
            />
          ) : (
            <>
              {activeContent.truncated && (
                <div className="mb-2 rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-[11px] text-[var(--text-muted)]">
                  Showing first 96 KB ({t.readOnly}). Use Download for full file.
                </div>
              )}
              <CodeBlock
                code={activeContent.content}
                language={activeContent.language}
                copyLabel={t.copyCode}
                copiedLabel={t.copied}
              />
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      {/* Controls & Search */}
      <div className="space-y-2 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3">
        <div className="flex items-center gap-2">
          <div className="flex rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setViewMode('tree')}
              className={`h-9 rounded-lg px-3 cursor-pointer ${
                viewMode === 'tree' ? 'bg-[var(--accent)] text-slate-950' : 'text-[var(--text-muted)]'
              }`}
            >
              {t.workspaceFiles}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('changes')}
              className={`h-9 rounded-lg px-3 cursor-pointer ${
                viewMode === 'changes' ? 'bg-[var(--accent)] text-slate-950' : 'text-[var(--text-muted)]'
              }`}
            >
              {t.changedFiles} ({changedFiles.length})
            </button>
          </div>

          {listResult?.currentPath && (
            <>
              <input
                ref={uploadInputRef}
                type="file"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f && listResult.currentPath) {
                    onUploadToWorkspace(f, listResult.currentPath);
                  }
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => uploadInputRef.current?.click()}
                className="ml-auto inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs font-medium cursor-pointer"
              >
                <FolderUp className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>{t.uploadToWorkspace}</span>
              </button>
            </>
          )}
        </div>

        {viewMode === 'tree' && (
          <div className="flex items-center gap-2">
            {listResult?.currentPath &&
              listResult.currentPath.toLowerCase() !== listResult.rootPath.toLowerCase() && (
                <button
                  type="button"
                  onClick={navigateUp}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] cursor-pointer"
                  aria-label={t.back}
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
              )}
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[var(--text-muted)]" />
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  const q = e.target.value;
                  setQuery(q);
                  onControl({
                    type: 'workspace_list_request',
                    windowId,
                    dirPath: listResult?.currentPath,
                    query: q || undefined,
                  });
                }}
                placeholder={t.searchFiles}
                className="h-10 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pl-9 pr-3 text-xs outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>
        )}

        {listResult?.currentPath && (
          <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
            <span className="truncate font-mono">{listResult.currentPath}</span>
            <span className="inline-flex shrink-0 items-center gap-1" title={t.hideSecretsNotice}>
              <Shield className="h-3 w-3" />
            </span>
          </div>
        )}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
        {viewMode === 'changes' ? (
          changedFiles.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border-hairline)] p-6 text-center text-xs text-[var(--text-muted)]">
              No uncommitted git changes detected.
            </div>
          ) : (
            changedFiles.map((cf) => (
              <div
                key={cf.path}
                className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2.5"
              >
                <button
                  type="button"
                  onClick={() => {
                    setOpenFilePath(cf.path);
                    setShowDiff(true);
                    onControl({ type: 'workspace_file_read', path: cf.path });
                    onControl({ type: 'workspace_diff_request', path: cf.path });
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                >
                  <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--accent)]">
                    {cf.status}
                  </span>
                  <span className="truncate font-mono text-xs">{cf.path.split(/[\\/]/).pop()}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onAttachFile(cf.path)}
                  className="h-9 rounded-lg border border-[var(--border-hairline)] px-2.5 text-[11px] font-medium cursor-pointer"
                >
                  @file
                </button>
              </div>
            ))
          )
        ) : listResult?.error ? (
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 text-xs text-[var(--text-muted)]">
            {listResult.error}
          </div>
        ) : !listResult ? (
          <div className="space-y-2 animate-pulse">
            <div className="h-11 rounded-xl bg-[var(--bg-subtle)]" />
            <div className="h-11 rounded-xl bg-[var(--bg-subtle)]" />
            <div className="h-11 rounded-xl bg-[var(--bg-subtle)]" />
          </div>
        ) : listResult.entries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-hairline)] p-6 text-center text-xs text-[var(--text-muted)]">
            Empty folder
          </div>
        ) : (
          listResult.entries.map((entry) => (
            <div
              key={entry.path}
              className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2"
            >
              <button
                type="button"
                onClick={() => {
                  if (entry.kind === 'dir') {
                    setQuery('');
                    onControl({ type: 'workspace_list_request', windowId, dirPath: entry.path });
                  } else {
                    setOpenFilePath(entry.path);
                    onControl({ type: 'workspace_file_read', path: entry.path });
                  }
                }}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left min-h-10 cursor-pointer"
              >
                {entry.kind === 'dir' ? (
                  <Folder className="h-4 w-4 shrink-0 text-amber-400" />
                ) : (
                  <FileCode2 className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                )}
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium">{entry.name}</div>
                  {typeof entry.size === 'number' && (
                    <div className="text-[10px] text-[var(--text-muted)] tabular-nums">
                      {entry.size < 1024 ? `${entry.size} B` : `${Math.round(entry.size / 1024)} KB`}
                    </div>
                  )}
                </div>
              </button>
              <button
                type="button"
                onClick={() => onAttachFile(entry.path)}
                className="h-9 shrink-0 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-[11px] font-semibold text-[var(--accent)] cursor-pointer"
              >
                @
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
