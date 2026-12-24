import React from 'react';

export type InlineToken =
  | { type: 'text'; value: string }
  | { type: 'bold'; value: string }
  | { type: 'italic'; value: string }
  | { type: 'strike'; value: string }
  | { type: 'code'; value: string }
  | { type: 'wikilink'; target: string; label: string };

const INLINE_PATTERN =
  /\[\[([^\]|\n[]+?)(?:\|([^\]\n[]+?))?\]\]|`([^`\n]+?)`|\*\*([^*\n]+?)\*\*|~~([^~\n]+?)~~|\*([^*\n]+?)\*/g;

/**
 * Pure linear-time inline Markdown & [[Wikilink]] tokenizer.
 * Never interprets raw HTML tags — angle brackets remain literal text nodes.
 */
export function parseInlineTokens(text: string): InlineToken[] {
  if (!text) return [];

  const tokens: InlineToken[] = [];
  let cursor = 0;

  for (const match of text.matchAll(INLINE_PATTERN)) {
    const start = match.index ?? 0;
    if (start > cursor) {
      tokens.push({ type: 'text', value: text.slice(cursor, start) });
    }

    if (match[1] !== undefined) {
      const target = match[1].trim();
      const label = (match[2] ?? match[1]).trim();
      if (target) {
        tokens.push({ type: 'wikilink', target, label: label || target });
      } else {
        tokens.push({ type: 'text', value: match[0] });
      }
    } else if (match[3] !== undefined) {
      tokens.push({ type: 'code', value: match[3] });
    } else if (match[4] !== undefined) {
      tokens.push({ type: 'bold', value: match[4] });
    } else if (match[5] !== undefined) {
      tokens.push({ type: 'strike', value: match[5] });
    } else if (match[6] !== undefined) {
      tokens.push({ type: 'italic', value: match[6] });
    }

    cursor = start + match[0].length;
  }

  if (cursor < text.length) {
    tokens.push({ type: 'text', value: text.slice(cursor) });
  }

  return tokens;
}

export function renderFormattedInline(
  text: string,
  onOpenWikilink: (target: string) => void
): React.ReactNode[] {
  const tokens = parseInlineTokens(text);

  return tokens.map((token, idx) => {
    switch (token.type) {
      case 'bold':
        return (
          <strong key={idx} className="font-semibold text-[var(--aether-ink)]">
            {token.value}
          </strong>
        );
      case 'italic':
        return (
          <em key={idx} className="italic">
            {token.value}
          </em>
        );
      case 'strike':
        return (
          <del key={idx} className="line-through text-[var(--aether-muted)]">
            {token.value}
          </del>
        );
      case 'code':
        return (
          <code
            key={idx}
            className="rounded-md bg-black/[0.06] px-1.5 py-0.5 font-mono text-[0.88em] text-[var(--aether-ink)] dark:bg-white/[0.08]"
          >
            {token.value}
          </code>
        );
      case 'wikilink':
        return (
          <button
            key={idx}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenWikilink(token.target);
            }}
            className="inline rounded-md px-1 py-0.5 font-medium text-[var(--aether-accent)] underline decoration-[var(--aether-accent)]/35 underline-offset-4 transition-colors hover:bg-[var(--aether-accent-soft)] hover:decoration-[var(--aether-accent)]"
          >
            {token.label}
          </button>
        );
      default:
        return <React.Fragment key={idx}>{token.value}</React.Fragment>;
    }
  });
}
