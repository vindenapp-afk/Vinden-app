import { PreferencesService } from './preferences.service';
import {
  createMockPrismaService,
  MockPrismaService,
} from '../../../test/factories/prisma-mock.factory';
import { putPreferencesSchema } from './schemas/job.schema';

describe('PreferencesService', () => {
  let service: PreferencesService;
  let prisma: MockPrismaService;

  beforeEach(() => {
    prisma = createMockPrismaService();
    service = new PreferencesService(prisma as any);
  });

  it('upserts and lowercases/dedupes skills', async () => {
    prisma.jobPreference.upsert.mockImplementation(({ create }: any) => ({
      ...create,
      updatedAt: new Date(),
    }));
    const res = await service.put('u1', {
      role: 'Backend',
      workModes: ['remote'],
      jobTypes: ['full_time'],
      skills: ['Python', 'python', ' Redis '],
    } as any);
    expect(res.preferencesSet).toBe(true);
    expect(res.preferences?.skills).toEqual(['python', 'redis']);
  });

  it('get returns preferencesSet=false when no row', async () => {
    prisma.jobPreference.findUnique.mockResolvedValue(null);
    const res = await service.get('u1');
    expect(res).toEqual({ preferencesSet: false, preferences: null });
  });

  it('get returns preferencesSet=true when a row exists', async () => {
    prisma.jobPreference.findUnique.mockResolvedValue({
      role: 'x',
      skills: [],
      workModes: ['remote'],
      markets: [],
      jobTypes: ['full_time'],
      onlyRemote: false,
      onlyResponsive: false,
    });
    const res = await service.get('u1');
    expect(res.preferencesSet).toBe(true);
  });
});

// Schema-level gate tests (the required trio + option lists live in Zod).
describe('putPreferencesSchema', () => {
  const base = { role: 'Backend', workModes: ['remote'], jobTypes: ['full_time'] };

  it('accepts the required trio', () => {
    expect(putPreferencesSchema.safeParse(base).success).toBe(true);
  });

  it('rejects a missing role', () => {
    expect(putPreferencesSchema.safeParse({ ...base, role: '' }).success).toBe(false);
  });

  it('rejects empty workModes', () => {
    expect(putPreferencesSchema.safeParse({ ...base, workModes: [] }).success).toBe(false);
  });

  it('rejects empty jobTypes', () => {
    expect(putPreferencesSchema.safeParse({ ...base, jobTypes: [] }).success).toBe(false);
  });

  it('accepts co_founder as a job type', () => {
    expect(putPreferencesSchema.safeParse({ ...base, jobTypes: ['co_founder'] }).success).toBe(
      true,
    );
  });

  it('rejects an unknown job type', () => {
    expect(putPreferencesSchema.safeParse({ ...base, jobTypes: ['ceo'] }).success).toBe(false);
  });

  it('rejects an off-list experience value', () => {
    expect(putPreferencesSchema.safeParse({ ...base, experience: 'senior' }).success).toBe(false);
  });

  it('rejects salary min>max', () => {
    expect(putPreferencesSchema.safeParse({ ...base, salaryMin: 100, salaryMax: 50 }).success).toBe(
      false,
    );
  });
});
