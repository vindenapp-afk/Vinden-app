import { buildIcs } from './ics';

describe('buildIcs', () => {
  const base = {
    id: 'evt-1',
    title: 'Team Sync',
    startAt: new Date('2026-08-01T09:00:00.000Z'),
    endAt: new Date('2026-08-01T10:30:00.000Z'),
    cancelled: false,
  };

  it('emits a well-formed VEVENT with UTC DTSTART/DTEND', () => {
    const ics = buildIcs(base);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('BEGIN:VEVENT');
    expect(ics).toContain('UID:evt-1@hatch.app');
    expect(ics).toContain('DTSTART:20260801T090000Z');
    expect(ics).toContain('DTEND:20260801T103000Z');
    expect(ics).toContain('SUMMARY:Team Sync');
    expect(ics).toContain('STATUS:CONFIRMED');
    expect(ics).toContain('END:VCALENDAR');
    // CRLF line endings (RFC 5545).
    expect(ics).toContain('\r\n');
  });

  it('marks cancelled events STATUS:CANCELLED', () => {
    expect(buildIcs({ ...base, cancelled: true })).toContain('STATUS:CANCELLED');
  });

  it('escapes commas, semicolons, backslashes and newlines in TEXT', () => {
    const ics = buildIcs({
      ...base,
      title: 'A, B; C\\D',
      description: 'line1\nline2',
    });
    expect(ics).toContain('SUMMARY:A\\, B\\; C\\\\D');
    expect(ics).toContain('DESCRIPTION:line1\\nline2');
  });

  it('uses venue/URL as LOCATION and omits DESCRIPTION when absent', () => {
    const ics = buildIcs({ ...base, location: 'Hall A' });
    expect(ics).toContain('LOCATION:Hall A');
    expect(ics).not.toContain('DESCRIPTION:');
  });

  it('folds content lines longer than 75 octets', () => {
    const ics = buildIcs({ ...base, description: 'x'.repeat(200) });
    const lines = ics.split('\r\n');
    // Every physical line is ≤75 octets; continuations begin with a space.
    for (const line of lines) {
      expect(Buffer.byteLength(line, 'utf8')).toBeLessThanOrEqual(75);
    }
    expect(lines.some((l) => l.startsWith(' '))).toBe(true);
  });
});
