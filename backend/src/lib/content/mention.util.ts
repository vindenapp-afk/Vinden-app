/**
 * Parse `@username` mention tokens out of free text (post/comment bodies).
 *
 * Returns the distinct lowercased usernames referenced, in first-seen order.
 * These are *candidates* only — the caller resolves them against the `users`
 * table (citext, case-insensitive) and emits `mention.created` per real match.
 *
 * A mention must be preceded by start-of-string or a non-word, non-`@`
 * character so that emails (`a@b`) and doubled `@@` do not produce mentions.
 */
const MENTION_RE = /(?:^|[^\w@])@([A-Za-z0-9_]{2,30})/g;

export function parseMentions(text: string | null | undefined): string[] {
  if (!text) return [];
  const seen = new Set<string>();
  for (const match of text.matchAll(MENTION_RE)) {
    seen.add(match[1].toLowerCase());
  }
  return [...seen];
}
