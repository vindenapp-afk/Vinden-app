import { replayDeliveredOutbox } from './outbox-replay';

describe('replayDeliveredOutbox', () => {
  const since = new Date('2026-10-01T10:00:00Z');
  const make = (rows: { type: string; n: bigint }[], executed = 0) => ({
    $queryRaw: jest.fn().mockResolvedValue(rows),
    $executeRaw: jest.fn().mockResolvedValue(executed),
  });

  it('is a dry run by default: reports the window, changes nothing', async () => {
    const prisma = make([
      { type: 'post.published', n: 7n },
      { type: 'comment.added', n: 3n },
    ]);

    const result = await replayDeliveredOutbox(prisma as never, { since });

    expect(result).toEqual({
      dryRun: true,
      matched: 10,
      requeued: 0,
      byType: { 'post.published': 7, 'comment.added': 3 },
    });
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
  });

  it('re-queues the matched rows only when explicitly applied', async () => {
    const prisma = make([{ type: 'post.published', n: 4n }], 4);

    const result = await replayDeliveredOutbox(prisma as never, { since, dryRun: false });

    expect(result.requeued).toBe(4);
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
    const sql = (prisma.$executeRaw.mock.calls[0][0] as TemplateStringsArray).join('?');
    // resets only DELIVERED rows; never touches undelivered ones
    expect(sql).toContain('UPDATE domain_event_outbox SET delivered_at = NULL');
  });

  it('does nothing (no UPDATE) when the window is empty', async () => {
    const prisma = make([]);
    const result = await replayDeliveredOutbox(prisma as never, { since, dryRun: false });
    expect(result).toMatchObject({ matched: 0, requeued: 0 });
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
  });

  it('rejects an invalid or inverted window', async () => {
    const prisma = make([]);
    await expect(
      replayDeliveredOutbox(prisma as never, { since: new Date('nope') }),
    ).rejects.toThrow('valid `since`');
    await expect(
      replayDeliveredOutbox(prisma as never, { since, until: new Date('2026-09-30T09:00:00Z') }),
    ).rejects.toThrow('must not be after');
  });

  it('caps the batch size', async () => {
    const prisma = make([{ type: 'x', n: 1n }], 1);
    await replayDeliveredOutbox(prisma as never, { since, limit: 10_000_000, dryRun: false });
    const params = prisma.$executeRaw.mock.calls[0].slice(1);
    expect(params).toContain(100_000);
  });
});
