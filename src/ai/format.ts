/**
 * The message format sent to the model (design 2.7), the same for all four calls:
 *
 *   <products>Restwell Sleep Gummies (also: Restwell, the gummies); ...</products>
 *   <message id="desc" from="customer" sent="2026-12-03T15:02:00Z">...</message>
 *
 * Message text is escaped, so a message can never close its own tag or forge another
 * one. The model may copy the escaped form into a quote; `unescapeText` and `repairQuote`
 * turn it back into what the customer wrote before the quote is verified.
 */
import type { Settings } from '../domain/api';
import type { Segment } from '../domain/types';
import { verify } from '../domain/quotes';

const ESCAPES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Escapes `&`, `<` and `>` in text, plus `"` in attribute values. */
export function escapeText(s: string, attribute = false): string {
  return s.replace(attribute ? /[&<>"]/g : /[&<>]/g, (c) => ESCAPES[c] ?? c);
}

/** Reverses `escapeText` (for quotes the model copied in escaped form). */
export function unescapeText(s: string): string {
  return s.replace(/&(amp|lt|gt|quot);/g, (_m, name: string) =>
    name === 'amp' ? '&' : name === 'lt' ? '<' : name === 'gt' ? '>' : '"',
  );
}

/**
 * Returns the quote as it should be verified: unchanged if it already matches the
 * segment, else with escapes undone. Never invents text; `verify` still decides.
 */
export function repairQuote(quote: string, segment: Segment | undefined): string {
  if (!segment || verify(quote, segment).ok) return quote;
  const plain = unescapeText(quote);
  return plain !== quote && verify(plain, segment).ok ? plain : quote;
}

export function formatProducts(products: Settings['products']): string {
  const items = products.map((p) =>
    p.nicknames.length > 0 ? `${p.name} (also: ${p.nicknames.join(', ')})` : p.name,
  );
  return `<products>${escapeText(items.join('; '))}</products>`;
}

export function formatSegment(s: Segment): string {
  const id = escapeText(s.id, true);
  const from = escapeText(s.authorRole, true);
  const sent = escapeText(s.createdAt, true);
  return `<message id="${id}" from="${from}" sent="${sent}">${escapeText(s.text)}</message>`;
}

/** The products line (when given) followed by one tag per segment, in thread order. */
export function formatMessages(segments: Segment[], products?: Settings['products']): string {
  const lines = segments.map(formatSegment);
  if (products) lines.unshift(formatProducts(products));
  return lines.join('\n');
}
