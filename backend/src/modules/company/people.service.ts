import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../lib/db/prisma.service';
import { ConnectionsService } from '../connections';
import { ListQueryDto } from './schemas/company.schema';

/**
 * Stage 8 (WS4.1) — People tab + mutual-connection previews. Reads
 * `company_members` joined to live users; connection state comes from the
 * connections barrel (no company-module coupling to `user_connections`).
 */
@Injectable()
export class PeopleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly connections: ConnectionsService,
  ) {}

  /** Company-header preview: mutual connections among the company's members. */
  async mutualPreview(viewerId: string, companyId: string) {
    const members = await this.prisma.companyMember.findMany({
      where: { companyId, user: { deletedAt: null } },
      select: { userId: true },
    });
    const memberIds = members.map((m) => m.userId).filter((id) => id !== viewerId);
    const connectedIds = await this.connections.connectedIdsAmong(viewerId, memberIds);
    const previewIds = [...connectedIds].slice(0, 3);
    const users = await this.prisma.user.findMany({
      where: { id: { in: previewIds } },
      select: { id: true, firstName: true, lastName: true, avatarUrl: true },
    });
    const byId = new Map(users.map((u) => [u.id, u]));
    return {
      count: connectedIds.size,
      preview: previewIds
        .map((id) => byId.get(id))
        .filter((u): u is NonNullable<typeof u> => !!u)
        .map((u) => ({
          userId: u.id,
          name: fullName(u.firstName, u.lastName),
          avatarUrl: u.avatarUrl,
        })),
    };
  }

  /** People tab: full team list + the subset the viewer is connected to (PYMK). */
  async people(viewerId: string, companyId: string, dto: ListQueryDto) {
    await this.assertLive(companyId);
    const cursor = decodeCursor(dto.cursor);

    const rows = await this.prisma.companyMember.findMany({
      where: {
        companyId,
        user: { deletedAt: null },
        ...(cursor
          ? {
              OR: [
                { createdAt: { lt: cursor.ts } },
                { createdAt: cursor.ts, userId: { lt: cursor.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { userId: 'desc' }],
      take: dto.limit + 1,
      select: {
        userId: true,
        role: true,
        title: true,
        createdAt: true,
        user: {
          select: {
            username: true,
            firstName: true,
            lastName: true,
            avatarUrl: true,
            headline: true,
            location: true,
            connectionCount: true,
          },
        },
      },
    });

    let nextCursor: string | undefined;
    if (rows.length > dto.limit) {
      const last = rows[dto.limit - 1];
      nextCursor = encodeCursor(last.createdAt, last.userId);
      rows.length = dto.limit;
    }

    const memberIds = rows.map((r) => r.userId).filter((id) => id !== viewerId);
    const [connectedIds, pendingIds] = await Promise.all([
      this.connections.connectedIdsAmong(viewerId, memberIds),
      this.connections.pendingIdsAmong(viewerId, memberIds),
    ]);

    const teamMembers = rows.map((r) => ({
      userId: r.userId,
      // The client opens profiles by username (`/profiles/:username`).
      username: r.user.username,
      name: fullName(r.user.firstName, r.user.lastName),
      avatarUrl: r.user.avatarUrl,
      headline: r.user.headline,
      location: r.user.location,
      connectionCount: r.user.connectionCount,
      title: r.title,
      role: r.role,
      viewer: {
        isConnected: connectedIds.has(r.userId),
        hasPendingRequest: pendingIds.has(r.userId),
        isSelf: r.userId === viewerId,
      },
    }));

    // People-you-may-know = the README definition: members the viewer already
    // connects to. V1 shows the full team list (Hatch-Pro gating is V2).
    const peopleYouMayKnow = teamMembers.filter((m) => m.viewer.isConnected);

    return { teamMembers, peopleYouMayKnow, nextCursor };
  }

  private async assertLive(companyId: string) {
    const company = await this.prisma.company.findFirst({
      where: { id: companyId, deletedAt: null },
      select: { id: true },
    });
    if (!company) throw new NotFoundException('company_not_found');
  }
}

function fullName(first: string | null, last: string | null): string | null {
  return [first, last].filter(Boolean).join(' ').trim() || null;
}

function encodeCursor(ts: Date, id: string): string {
  return Buffer.from(`${ts.toISOString()}|${id}`).toString('base64url');
}

function decodeCursor(raw: string | undefined): { ts: Date; id: string } | null {
  if (!raw) return null;
  const decoded = Buffer.from(raw, 'base64url').toString('utf8');
  const sep = decoded.lastIndexOf('|');
  if (sep === -1) return null;
  const ts = decoded.slice(0, sep);
  const id = decoded.slice(sep + 1);
  if (!ts || !id) return null;
  return { ts: new Date(ts), id };
}
