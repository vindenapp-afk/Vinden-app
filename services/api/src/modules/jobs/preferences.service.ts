import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infra/db/prisma.service';
import { PutPreferencesDto } from './schemas/job.schema';

/**
 * Stage 7 (WS4) — job preferences (one row per user, userId PK). The required
 * trio (role + ≥1 work mode + ≥1 job type) is enforced by the Zod schema
 * (`preferences_incomplete` → 422). PUT is a full-replace of provided fields;
 * private config, so no domain event. `preferencesSet` drives the client's
 * Empty-state vs Discover routing.
 */
@Injectable()
export class PreferencesService {
  constructor(private readonly prisma: PrismaService) {}

  async put(userId: string, dto: PutPreferencesDto) {
    const skills = dedupe((dto.skills ?? []).map((s) => s.trim().toLowerCase()));
    const workModes = dedupe(dto.workModes);
    const jobTypes = dedupe(dto.jobTypes);
    const markets = dedupe((dto.markets ?? []).map((m) => m.trim()));

    const data = {
      role: dto.role,
      location: dto.location ?? null,
      salaryMin: dto.salaryMin ?? null,
      salaryMax: dto.salaryMax ?? null,
      skills,
      workModes,
      markets,
      jobTypes,
      experience: dto.experience ?? null,
      companySize: dto.companySize ?? null,
      investmentStage: dto.investmentStage ?? null,
      onlyRemote: dto.onlyRemote ?? false,
      onlyResponsive: dto.onlyResponsive ?? false,
    };

    const row = await this.prisma.jobPreference.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
    });
    return this.serialize(row, true);
  }

  async get(userId: string) {
    const row = await this.prisma.jobPreference.findUnique({ where: { userId } });
    if (!row) return { preferencesSet: false, preferences: null };
    return this.serialize(row, true);
  }

  private serialize(row: any, _set: boolean) {
    return {
      preferencesSet: true,
      preferences: {
        role: row.role,
        location: row.location,
        salaryMin: row.salaryMin,
        salaryMax: row.salaryMax,
        skills: row.skills as string[],
        workModes: row.workModes as string[],
        markets: row.markets as string[],
        jobTypes: row.jobTypes as string[],
        experience: row.experience,
        companySize: row.companySize,
        investmentStage: row.investmentStage,
        onlyRemote: row.onlyRemote,
        onlyResponsive: row.onlyResponsive,
        updatedAt: row.updatedAt,
      },
    };
  }
}

function dedupe<T>(values: T[]): T[] {
  return [...new Set(values)];
}
