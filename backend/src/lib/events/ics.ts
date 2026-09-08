/**
 * Stage 6 (WS7.2) — hand-rolled RFC-5545 VEVENT builder. The subset needed for
 * a single event is ~30 lines of string building; an `ics` package is not worth
 * the supply-chain surface (Stages 3–5 added zero deps). Handles the two things
 * that actually bite: text escaping (`\ , ; \n`) and 75-octet line folding.
 */

export interface IcsEvent {
  id: string;
  title: string;
  description?: string | null;
  startAt: Date;
  endAt: Date;
  location?: string | null; // venue or meeting URL
  cancelled: boolean;
}

/** RFC-5545 §3.3.11 TEXT escaping. Order matters: backslash first. */
function escapeText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/** RFC-5545 §3.1 — fold content lines longer than 75 octets (CRLF + space). */
function foldLine(line: string): string {
  if (Buffer.byteLength(line, 'utf8') <= 75) return line;
  const out: string[] = [];
  let current = '';
  let currentBytes = 0;
  for (const ch of line) {
    const chBytes = Buffer.byteLength(ch, 'utf8');
    // Continuation lines start with a space, so cap them at 74 octets of content.
    const limit = out.length === 0 ? 75 : 74;
    if (currentBytes + chBytes > limit) {
      out.push(current);
      current = ch;
      currentBytes = chBytes;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  out.push(current);
  return out.join('\r\n ');
}

/** `YYYYMMDDTHHMMSSZ` UTC form (DTSTART/DTEND/DTSTAMP). */
function toIcsUtc(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
}

export function buildIcs(event: IcsEvent): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Hatch//Events//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${event.id}@hatch.app`,
    `DTSTAMP:${toIcsUtc(new Date())}`,
    `DTSTART:${toIcsUtc(event.startAt)}`,
    `DTEND:${toIcsUtc(event.endAt)}`,
    `SUMMARY:${escapeText(event.title)}`,
  ];
  if (event.description) lines.push(`DESCRIPTION:${escapeText(event.description)}`);
  if (event.location) lines.push(`LOCATION:${escapeText(event.location)}`);
  lines.push(`STATUS:${event.cancelled ? 'CANCELLED' : 'CONFIRMED'}`);
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}
