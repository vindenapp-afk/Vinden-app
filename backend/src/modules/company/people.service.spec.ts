import { NotFoundException } from '@nestjs/common';
import { PeopleService } from './people.service';
import {
  createMockPrismaService,
  MockPrismaService,
} from '../../../test/factories/prisma-mock.factory';

const COMPANY_A = '11111111-1111-4111-8111-1111111111a1';
const VIEWER = 'viewer-1';

describe('PeopleService', () => {
  let service: PeopleService;
  let prisma: MockPrismaService;
  let connections: any;

  beforeEach(() => {
    prisma = createMockPrismaService();
    connections = {
      connectedIdsAmong: jest.fn().mockResolvedValue(new Set()),
      pendingIdsAmong: jest.fn().mockResolvedValue(new Set()),
    };
    service = new PeopleService(prisma as any, connections);
    prisma.company.findFirst.mockResolvedValue({ id: COMPANY_A });
    prisma.user.findMany.mockResolvedValue([]);
  });

  describe('mutualPreview()', () => {
    it('excludes the viewer from the candidate set passed to connections', async () => {
      prisma.companyMember.findMany.mockResolvedValue([
        { userId: VIEWER },
        { userId: 'm1' },
        { userId: 'm2' },
      ]);
      await service.mutualPreview(VIEWER, COMPANY_A);
      expect(connections.connectedIdsAmong).toHaveBeenCalledWith(VIEWER, ['m1', 'm2']);
    });

    it('count reflects the full mutual set, preview caps at 3', async () => {
      prisma.companyMember.findMany.mockResolvedValue([
        { userId: 'm1' },
        { userId: 'm2' },
        { userId: 'm3' },
        { userId: 'm4' },
      ]);
      connections.connectedIdsAmong.mockResolvedValue(new Set(['m1', 'm2', 'm3', 'm4']));
      prisma.user.findMany.mockResolvedValue([
        { id: 'm1', firstName: 'A', lastName: 'One', avatarUrl: null },
        { id: 'm2', firstName: 'B', lastName: 'Two', avatarUrl: null },
        { id: 'm3', firstName: 'C', lastName: 'Three', avatarUrl: null },
      ]);
      const res = await service.mutualPreview(VIEWER, COMPANY_A);
      expect(res.count).toBe(4);
      expect(res.preview).toHaveLength(3);
    });

    it('returns count 0 and an empty preview with no mutual connections', async () => {
      prisma.companyMember.findMany.mockResolvedValue([{ userId: 'm1' }]);
      connections.connectedIdsAmong.mockResolvedValue(new Set());
      const res = await service.mutualPreview(VIEWER, COMPANY_A);
      expect(res).toEqual({ count: 0, preview: [] });
    });
  });

  describe('people() — team list + PYMK', () => {
    function memberRow(userId: string, overrides: any = {}) {
      return {
        userId,
        role: 'member',
        title: null,
        createdAt: new Date(),
        user: {
          firstName: 'First',
          lastName: userId,
          avatarUrl: null,
          headline: 'Engineer',
          location: 'Remote',
          connectionCount: 0,
        },
        ...overrides,
      };
    }

    it('404s when the company is not live', async () => {
      prisma.company.findFirst.mockResolvedValue(null);
      await expect(service.people(VIEWER, COMPANY_A, { limit: 20 } as any)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('flags isConnected/hasPendingRequest/isSelf correctly per member', async () => {
      prisma.companyMember.findMany.mockResolvedValue([
        memberRow(VIEWER),
        memberRow('connected-1'),
        memberRow('pending-1'),
        memberRow('stranger-1'),
      ]);
      connections.connectedIdsAmong.mockResolvedValue(new Set(['connected-1']));
      connections.pendingIdsAmong.mockResolvedValue(new Set(['pending-1']));

      const res = await service.people(VIEWER, COMPANY_A, { limit: 20 } as any);
      const byId = new Map(res.teamMembers.map((m: any) => [m.userId, m]));
      expect(byId.get(VIEWER).viewer).toEqual({
        isConnected: false,
        hasPendingRequest: false,
        isSelf: true,
      });
      expect(byId.get('connected-1').viewer.isConnected).toBe(true);
      expect(byId.get('pending-1').viewer.hasPendingRequest).toBe(true);
      expect(byId.get('stranger-1').viewer).toEqual({
        isConnected: false,
        hasPendingRequest: false,
        isSelf: false,
      });
    });

    it('peopleYouMayKnow is exactly the connected subset of the team list', async () => {
      prisma.companyMember.findMany.mockResolvedValue([
        memberRow('connected-1'),
        memberRow('stranger-1'),
      ]);
      connections.connectedIdsAmong.mockResolvedValue(new Set(['connected-1']));

      const res = await service.people(VIEWER, COMPANY_A, { limit: 20 } as any);
      expect(res.peopleYouMayKnow.map((m: any) => m.userId)).toEqual(['connected-1']);
    });

    it('never asks connections about the viewer themself', async () => {
      prisma.companyMember.findMany.mockResolvedValue([memberRow(VIEWER), memberRow('m1')]);
      await service.people(VIEWER, COMPANY_A, { limit: 20 } as any);
      expect(connections.connectedIdsAmong).toHaveBeenCalledWith(VIEWER, ['m1']);
      expect(connections.pendingIdsAmong).toHaveBeenCalledWith(VIEWER, ['m1']);
    });
  });
});
