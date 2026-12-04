import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

const KEYWORDS = new Set([
  'import', 'export', 'from', 'const', 'let', 'var', 'function', 'return', 'async', 'await',
  'if', 'else', 'for', 'while', 'switch', 'case', 'break', 'default', 'try', 'catch', 'finally',
  'throw', 'new', 'class', 'interface', 'type', 'extends', 'implements', 'true', 'false', 'null',
  'undefined', 'def', 'in', 'not', 'and', 'or', 'None', 'True', 'False', 'pub', 'fn', 'struct',
]);

function highlightLine(line: string, keyPrefix: string) {
  // Tokenize comments, strings, numbers, identifiers cleanly as React spans
  const tokens: Array<{ text: string; cls: string }> = [];
  const rx = /(\/\/.*$|#.*$|"(?:\\.|[^"])*"|'(?:\\.|[^'])*'|`(?:\\.|[^`])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_]\w*\b)/gm;
  let lastIdx = 0;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(line)) !== null) {
    if (m.index > lastIdx) {
      tokens.push({ text: line.slice(lastIdx, m.index), cls: '' });
    }
    const tok = m[0];
    let cls = '';
    if (tok.startsWith('//') || tok.startsWith('#')) {
      cls = 'text-slate-400 italic';
    } else if (tok.startsWith('"') || tok.startsWith("'") || tok.startsWith('`')) {
      cls = 'text-emerald-400';
    } else if (/^\d/.test(tok)) {
      cls = 'text-amber-300';
    } else if (KEYWORDS.has(tok)) {
      cls = 'text-sky-400 font-semibold';
    }
    tokens.push({ text: tok, cls });
    lastIdx = rx.lastIndex;
  }
  if (lastIdx < line.length) {
    tokens.push({ text: line.slice(lastIdx), cls: '' });
  }
  if (tokens.length === 0) return ' ';
  return tokens.map((t, i) =>
    t.cls ? (
      <span key={`${keyPrefix}-${i}`} className={t.cls}>
        {t.text}
      </span>
    ) : (
      t.text
    ),
  );
}

export function CodeBlock({
  code,
  language = 'plaintext',
  copyLabel = 'Copy',
  copiedLabel = 'Copied',
}: {
  code: string;
  language?: string;
  copyLabel?: string;
  copiedLabel?: string;
}) {
  const [copied, setCopied] = useState(false);
  const lines = code.split('\n');

  return (
    <div className="my-2 overflow-hidden rounded-xl border border-slate-700/70 bg-slate-950 text-slate-100">
      <div className="flex items-center justify-between border-b border-slate-800 px-3 py-1.5 text-[11px] text-slate-400">
        <span className="font-mono uppercase">{language || 'code'}</span>
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(code);
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1500);
            } catch {}
          }}
          className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 py-1 text-slate-300 hover:bg-slate-800 cursor-pointer"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          <span>{copied ? copiedLabel : copyLabel}</span>
        </button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-[12px] leading-relaxed">
        <code>
          {lines.map((ln, idx) => (
            <div key={idx} className="whitespace-pre">
              {highlightLine(ln, `l${idx}`)}
            </div>
          ))}
        </code>
      </pre>
    </div>
  );
}

function renderInlineMarkdown(text: string) {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((p, idx) => {
    if (p.startsWith('`') && p.endsWith('`') && p.length >= 2) {
      return (
        <code
          key={idx}
          className="rounded bg-black/20 px-1.5 py-0.5 font-mono text-[12px] dark:bg-white/10"
        >
          {p.slice(1, -1)}
        </code>
      );
    }
    if (p.startsWith('**') && p.endsWith('**') && p.length >= 4) {
      return (
        <strong key={idx} className="font-semibold">
          {p.slice(2, -2)}
        </strong>
      );
    }
    return p;
  });
}

export function RichMessageText({
  content,
  defaultLanguage,
  copyLabel,
  copiedLabel,
}: {
  content: string;
  defaultLanguage?: string;
  copyLabel?: string;
  copiedLabel?: string;
}) {
  if (defaultLanguage && !content.includes('```')) {
    return (
      <CodeBlock
        code={content}
        language={defaultLanguage}
        copyLabel={copyLabel}
        copiedLabel={copiedLabel}
      />
    );
  }

  const segments = content.split(/(```[\w-]*\n[\s\S]*?```)/g);
  return (
    <div className="space-y-1.5 text-sm leading-relaxed break-words" dir="auto">
      {segments.map((seg, idx) => {
        if (seg.startsWith('```') && seg.endsWith('```')) {
          const firstNewline = seg.indexOf('\n');
          const lang = firstNewline > 3 ? seg.slice(3, firstNewline).trim() : 'code';
          const body = firstNewline !== -1 ? seg.slice(firstNewline + 1, -3) : seg.slice(3, -3);
          return (
            <CodeBlock
              key={idx}
              code={body.replace(/\n$/, '')}
              language={lang}
              copyLabel={copyLabel}
              copiedLabel={copiedLabel}
            />
          );
        }
        return (
          <div key={idx} className="whitespace-pre-wrap">
            {seg.split('\n').map((line, lIdx) => (
              <div key={lIdx} className={line.startsWith('### ') ? 'font-semibold text-base mt-1' : ''}>
                {renderInlineMarkdown(line.replace(/^#{1,3}\s+/, ''))}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
