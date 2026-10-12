import {
  updateProfileSchema,
  userExperienceSchema,
  userEducationSchema,
  userSkillSchema,
  userSocialLinkSchema,
} from './profile.schema';

describe('profile.schema', () => {
  describe('updateProfileSchema', () => {
    it('trims names, supports a single name, and rejects blank or oversized first names', () => {
      expect(updateProfileSchema.parse({ firstName: '  Ada  ', lastName: '' })).toEqual({ firstName: 'Ada', lastName: '' });
      expect(updateProfileSchema.safeParse({ firstName: '   ' }).success).toBe(false);
      expect(updateProfileSchema.safeParse({ firstName: 'a'.repeat(101) }).success).toBe(false);
      expect(updateProfileSchema.safeParse({ lastName: 'a'.repeat(101) }).success).toBe(false);
      expect(updateProfileSchema.parse({ firstName: '李', lastName: '王' }).firstName).toBe('李');
    });
    it('accepts an empty object (all fields optional)', () => {
      expect(updateProfileSchema.safeParse({}).success).toBe(true);
    });

    it('rejects a headline over 100 characters', () => {
      expect(updateProfileSchema.safeParse({ headline: 'a'.repeat(101) }).success).toBe(false);
    });

    it('accepts a headline at exactly 100 characters', () => {
      expect(updateProfileSchema.safeParse({ headline: 'a'.repeat(100) }).success).toBe(true);
    });

    it('rejects an aboutMe over 1500 characters', () => {
      expect(updateProfileSchema.safeParse({ aboutMe: 'a'.repeat(1501) }).success).toBe(false);
    });

    it('rejects a pronouns field over 50 characters', () => {
      expect(updateProfileSchema.safeParse({ pronouns: 'a'.repeat(51) }).success).toBe(false);
    });

    it('rejects a location over 100 characters', () => {
      expect(updateProfileSchema.safeParse({ location: 'a'.repeat(101) }).success).toBe(false);
    });

    it('rejects a malformed coverImageUrl', () => {
      expect(updateProfileSchema.safeParse({ coverImageUrl: 'not-a-url' }).success).toBe(false);
    });
  });

  describe('userExperienceSchema', () => {
    const valid = { jobTitle: 'Engineer' };

    it('accepts a minimal valid payload', () => {
      expect(userExperienceSchema.safeParse(valid).success).toBe(true);
    });

    it('rejects a missing jobTitle', () => {
      expect(userExperienceSchema.safeParse({}).success).toBe(false);
    });

    it('rejects a jobTitle over 100 characters', () => {
      expect(userExperienceSchema.safeParse({ jobTitle: 'a'.repeat(101) }).success).toBe(false);
    });

    it('rejects an invalid employmentType', () => {
      const result = userExperienceSchema.safeParse({ ...valid, employmentType: 'gig' });
      expect(result.success).toBe(false);
    });

    it('rejects an invalid workMode', () => {
      const result = userExperienceSchema.safeParse({ ...valid, workMode: 'space' });
      expect(result.success).toBe(false);
    });

    it('rejects endDate before startDate', () => {
      const result = userExperienceSchema.safeParse({
        ...valid,
        startDate: '2026-06-01T00:00:00.000Z',
        endDate: '2026-01-01T00:00:00.000Z',
      });
      expect(result.success).toBe(false);
    });

    it('accepts endDate after startDate', () => {
      const result = userExperienceSchema.safeParse({
        ...valid,
        startDate: '2026-01-01T00:00:00.000Z',
        endDate: '2026-06-01T00:00:00.000Z',
      });
      expect(result.success).toBe(true);
    });

    it('defaults isCurrent to false when omitted', () => {
      const result = userExperienceSchema.safeParse(valid);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.isCurrent).toBe(false);
      }
    });

    it('rejects a description over 1000 characters', () => {
      const result = userExperienceSchema.safeParse({ ...valid, description: 'a'.repeat(1001) });
      expect(result.success).toBe(false);
    });
  });

  describe('userEducationSchema', () => {
    const valid = { institution: 'Hatch University' };

    it('accepts a minimal valid payload', () => {
      expect(userEducationSchema.safeParse(valid).success).toBe(true);
    });

    it('rejects a missing institution', () => {
      expect(userEducationSchema.safeParse({}).success).toBe(false);
    });

    it('rejects endDate before startDate', () => {
      const result = userEducationSchema.safeParse({
        ...valid,
        startDate: '2026-06-01T00:00:00.000Z',
        endDate: '2026-01-01T00:00:00.000Z',
      });
      expect(result.success).toBe(false);
    });

    it('accepts endDate after startDate', () => {
      const result = userEducationSchema.safeParse({
        ...valid,
        startDate: '2026-01-01T00:00:00.000Z',
        endDate: '2026-06-01T00:00:00.000Z',
      });
      expect(result.success).toBe(true);
    });

    it('rejects a description over 1000 characters', () => {
      const result = userEducationSchema.safeParse({ ...valid, description: 'a'.repeat(1001) });
      expect(result.success).toBe(false);
    });
  });

  describe('userSkillSchema', () => {
    it('accepts a valid skill', () => {
      expect(userSkillSchema.safeParse({ skill: 'TypeScript' }).success).toBe(true);
    });

    it('rejects an empty skill', () => {
      expect(userSkillSchema.safeParse({ skill: '' }).success).toBe(false);
    });

    it('rejects a skill over 50 characters', () => {
      expect(userSkillSchema.safeParse({ skill: 'a'.repeat(51) }).success).toBe(false);
    });
  });

  describe('userSocialLinkSchema', () => {
    it('accepts a valid platform and URL', () => {
      const result = userSocialLinkSchema.safeParse({
        platform: 'github',
        url: 'https://github.com/hatch',
      });
      expect(result.success).toBe(true);
    });

    it('rejects a missing platform', () => {
      expect(userSocialLinkSchema.safeParse({ url: 'https://github.com/hatch' }).success).toBe(
        false,
      );
    });

    it('rejects a malformed URL', () => {
      expect(userSocialLinkSchema.safeParse({ platform: 'github', url: 'not-a-url' }).success).toBe(
        false,
      );
    });
  });
});
