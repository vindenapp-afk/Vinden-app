import { effectiveStatus, isFull } from './visibility';

describe('effectiveStatus', () => {
  const start = new Date('2026-08-01T09:00:00.000Z');
  const end = new Date('2026-08-01T10:00:00.000Z');

  it('returns cancelled/draft verbatim regardless of the clock', () => {
    expect(effectiveStatus({ status: 'cancelled', startAt: start, endAt: end }, start)).toBe(
      'cancelled',
    );
    expect(effectiveStatus({ status: 'draft', startAt: start, endAt: end }, start)).toBe('draft');
  });

  it('derives upcoming before start_at', () => {
    const now = new Date('2026-08-01T08:59:59.000Z');
    expect(effectiveStatus({ status: 'upcoming', startAt: start, endAt: end }, now)).toBe(
      'upcoming',
    );
  });

  it('derives live at the start boundary (now == start_at)', () => {
    expect(effectiveStatus({ status: 'upcoming', startAt: start, endAt: end }, start)).toBe('live');
  });

  it('derives live between start and end', () => {
    const now = new Date('2026-08-01T09:30:00.000Z');
    expect(effectiveStatus({ status: 'upcoming', startAt: start, endAt: end }, now)).toBe('live');
  });

  it('derives past at the end boundary (now == end_at)', () => {
    expect(effectiveStatus({ status: 'live', startAt: start, endAt: end }, end)).toBe('past');
  });

  it('never trusts a stale materialized column (stored=upcoming but time is past)', () => {
    const now = new Date('2026-08-01T11:00:00.000Z');
    expect(effectiveStatus({ status: 'upcoming', startAt: start, endAt: end }, now)).toBe('past');
  });
});

describe('isFull', () => {
  it('is false for unlimited capacity (null)', () => {
    expect(isFull(null, 1000)).toBe(false);
  });
  it('is true only when attendeeCount >= capacity', () => {
    expect(isFull(2, 1)).toBe(false);
    expect(isFull(2, 2)).toBe(true);
    expect(isFull(2, 3)).toBe(true);
  });
});
