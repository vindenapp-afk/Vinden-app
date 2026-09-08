import { Prisma } from '@prisma/client';
import {
  loadViewerConnectionState,
  resolveViewerConnectionState,
  viewerConnectionStateSelect,
} from './viewer-connection.helper';

describe('resolveViewerConnectionState', () => {
  const viewer = 'viewer-uuid';

  it("returns 'self' for the viewer's own post, whatever the row says", () => {
    expect(resolveViewerConnectionState(viewer, viewer, null)).toBe('self');
    expect(resolveViewerConnectionState(viewer, viewer, 'accepted')).toBe('self');
  });

  it("maps a missing edge to 'none'", () => {
    expect(resolveViewerConnectionState(viewer, 'other', null)).toBe('none');
    expect(resolveViewerConnectionState(viewer, 'other', undefined)).toBe('none');
  });

  it('passes an existing edge through unchanged', () => {
    expect(resolveViewerConnectionState(viewer, 'other', 'pending')).toBe('pending');
    expect(resolveViewerConnectionState(viewer, 'other', 'accepted')).toBe('accepted');
    expect(resolveViewerConnectionState(viewer, 'other', 'blocked')).toBe('blocked');
  });
});

describe('viewerConnectionStateSelect', () => {
  it('matches the pair in both directions and aliases the column', () => {
    const sql = viewerConnectionStateSelect('viewer-uuid', Prisma.raw('p.author_id'));
    const text = sql.sql.replace(/\s+/g, ' ');
    expect(text).toContain('AS viewer_connection_state');
    expect(text).toContain('uc.user_id = ?::uuid AND uc.connection_id = p.author_id');
    expect(text).toContain('uc.user_id = p.author_id AND uc.connection_id = ?::uuid');
    // The viewer id is bound, never inlined.
    expect(sql.values).toEqual(['viewer-uuid', 'viewer-uuid']);
  });
});

describe('loadViewerConnectionState', () => {
  it("short-circuits to 'self' without querying", async () => {
    const prisma = { $queryRaw: jest.fn() };
    await expect(loadViewerConnectionState(prisma as any, 'u1', 'u1')).resolves.toBe('self');
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it("returns 'none' when no row comes back", async () => {
    const prisma = { $queryRaw: jest.fn().mockResolvedValue([]) };
    await expect(loadViewerConnectionState(prisma as any, 'u1', 'u2')).resolves.toBe('none');
  });

  it('returns the stored state', async () => {
    const prisma = { $queryRaw: jest.fn().mockResolvedValue([{ state: 'pending' }]) };
    await expect(loadViewerConnectionState(prisma as any, 'u1', 'u2')).resolves.toBe('pending');
  });
});
