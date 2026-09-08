import {
  profileBaseSchema,
  roleSchema,
  interestsSchema,
  communitiesSchema,
} from './onboarding.schema';

describe('onboarding.schema', () => {
  describe('profileBaseSchema', () => {
    it('accepts a minimal valid payload (firstName only)', () => {
      const result = profileBaseSchema.safeParse({ firstName: 'Jane' });
      expect(result.success).toBe(true);
    });

    it('rejects an empty firstName', () => {
      const result = profileBaseSchema.safeParse({ firstName: '' });
      expect(result.success).toBe(false);
    });

    it('rejects a firstName over 50 characters', () => {
      const result = profileBaseSchema.safeParse({ firstName: 'a'.repeat(51) });
      expect(result.success).toBe(false);
    });

    it('rejects a firstName containing digits or special characters', () => {
      const result = profileBaseSchema.safeParse({ firstName: 'Jane123' });
      expect(result.success).toBe(false);
    });

    it('rejects a lastName over 50 characters', () => {
      const result = profileBaseSchema.safeParse({ firstName: 'Jane', lastName: 'b'.repeat(51) });
      expect(result.success).toBe(false);
    });

    it('accepts an optional avatarMediaId as a uuid', () => {
      const result = profileBaseSchema.safeParse({
        firstName: 'Jane',
        avatarMediaId: '019f36bc-357b-7cda-9bf9-601b4f30c6b4',
      });
      expect(result.success).toBe(true);
    });

    it('rejects a non-uuid avatarMediaId', () => {
      const result = profileBaseSchema.safeParse({
        firstName: 'Jane',
        avatarMediaId: 'not-a-uuid',
      });
      expect(result.success).toBe(false);
    });

    it('rejects a malformed avatarUrl', () => {
      const result = profileBaseSchema.safeParse({ firstName: 'Jane', avatarUrl: 'not-a-url' });
      expect(result.success).toBe(false);
    });
  });

  describe('roleSchema — student', () => {
    const base = { role: 'student' as const, eduLevel: 'Graduate' as const };

    it('requires field/year/degree for Graduate', () => {
      const result = roleSchema.safeParse(base);
      expect(result.success).toBe(false);
    });

    it('accepts Graduate with field/year/degree present', () => {
      const result = roleSchema.safeParse({
        ...base,
        field: 'Computer Science',
        year: '2026',
        degree: 'B.Tech',
      });
      expect(result.success).toBe(true);
    });

    it('requires field/year/degree for Undergraduate', () => {
      const result = roleSchema.safeParse({ role: 'student', eduLevel: 'Undergraduate' });
      expect(result.success).toBe(false);
    });

    it('does not require field/year/degree for High School', () => {
      const result = roleSchema.safeParse({ role: 'student', eduLevel: 'High School' });
      expect(result.success).toBe(true);
    });

    it('rejects an invalid eduLevel', () => {
      const result = roleSchema.safeParse({ role: 'student', eduLevel: 'PhD' });
      expect(result.success).toBe(false);
    });
  });

  describe('roleSchema — founder', () => {
    const valid = {
      role: 'founder' as const,
      startupName: 'Hatch',
      industry: 'Tech & Software',
      stage: 'MVP / Prototyping',
      teamSize: '1',
      fundingStage: 'Pre-Seed',
    };

    it('accepts a valid founder payload', () => {
      expect(roleSchema.safeParse(valid).success).toBe(true);
    });

    it('rejects a missing startupName', () => {
      const { startupName, ...rest } = valid;
      expect(roleSchema.safeParse(rest).success).toBe(false);
    });

    it('rejects an empty startupName', () => {
      expect(roleSchema.safeParse({ ...valid, startupName: '' }).success).toBe(false);
    });

    it('rejects a malformed website URL', () => {
      expect(roleSchema.safeParse({ ...valid, website: 'not-a-url' }).success).toBe(false);
    });

    it('accepts a valid website URL', () => {
      expect(roleSchema.safeParse({ ...valid, website: 'https://hatch.app' }).success).toBe(true);
    });
  });

  describe('roleSchema — professional', () => {
    const valid = {
      role: 'professional' as const,
      jobTitle: 'Engineer',
      industry: 'Tech & Software',
      experienceLevel: '1–3 years',
      employmentType: 'Full-time',
      careerGoals: ['Learning new skills'],
    };

    it('accepts a valid professional payload', () => {
      expect(roleSchema.safeParse(valid).success).toBe(true);
    });

    it('rejects a missing jobTitle', () => {
      const { jobTitle, ...rest } = valid;
      expect(roleSchema.safeParse(rest).success).toBe(false);
    });

    it('rejects more than 5 career goals', () => {
      const result = roleSchema.safeParse({
        ...valid,
        careerGoals: ['a', 'b', 'c', 'd', 'e', 'f'],
      });
      expect(result.success).toBe(false);
    });

    it('accepts exactly 5 career goals', () => {
      const result = roleSchema.safeParse({
        ...valid,
        careerGoals: ['a', 'b', 'c', 'd', 'e'],
      });
      expect(result.success).toBe(true);
    });
  });

  describe('roleSchema — freelancer', () => {
    const valid = {
      role: 'freelancer' as const,
      primarySkill: 'Design',
      category: 'Design',
      freelanceType: 'Hourly',
    };

    it('accepts a valid freelancer payload with no rates', () => {
      expect(roleSchema.safeParse(valid).success).toBe(true);
    });

    it('rejects a missing primarySkill', () => {
      const { primarySkill, ...rest } = valid;
      expect(roleSchema.safeParse(rest).success).toBe(false);
    });

    it('rejects minRate greater than maxRate', () => {
      const result = roleSchema.safeParse({ ...valid, minRate: 100, maxRate: 50 });
      expect(result.success).toBe(false);
    });

    it('accepts minRate equal to maxRate', () => {
      const result = roleSchema.safeParse({ ...valid, minRate: 50, maxRate: 50 });
      expect(result.success).toBe(true);
    });

    it('rejects a negative minRate', () => {
      const result = roleSchema.safeParse({ ...valid, minRate: -1 });
      expect(result.success).toBe(false);
    });

    it('rejects a malformed portfolioUrl', () => {
      const result = roleSchema.safeParse({ ...valid, portfolioUrl: 'not-a-url' });
      expect(result.success).toBe(false);
    });
  });

  describe('roleSchema — discriminated union', () => {
    it('rejects an unknown role literal', () => {
      const result = roleSchema.safeParse({ role: 'astronaut' });
      expect(result.success).toBe(false);
    });
  });

  describe('interestsSchema', () => {
    it('rejects fewer than 3 topics when not skipped', () => {
      const result = interestsSchema.safeParse({ topics: ['a', 'b'] });
      expect(result.success).toBe(false);
    });

    it('accepts exactly 3 topics', () => {
      const result = interestsSchema.safeParse({ topics: ['a', 'b', 'c'] });
      expect(result.success).toBe(true);
    });

    it('accepts skipped:true with no topics', () => {
      const result = interestsSchema.safeParse({ skipped: true });
      expect(result.success).toBe(true);
    });

    it('rejects an empty payload (not skipped, no topics)', () => {
      const result = interestsSchema.safeParse({});
      expect(result.success).toBe(false);
    });
  });

  describe('communitiesSchema', () => {
    it('accepts an array of uuids', () => {
      const result = communitiesSchema.safeParse({
        communityIds: ['019f36bc-357b-7cda-9bf9-601b4f30c6b4'],
      });
      expect(result.success).toBe(true);
    });

    it('accepts an empty array', () => {
      const result = communitiesSchema.safeParse({ communityIds: [] });
      expect(result.success).toBe(true);
    });

    it('rejects a non-uuid entry', () => {
      const result = communitiesSchema.safeParse({ communityIds: ['not-a-uuid'] });
      expect(result.success).toBe(false);
    });
  });
});
