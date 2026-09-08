import { updateNotificationSettingsSchema, updateInterestsSchema } from './settings.schema';

describe('settings.schema', () => {
  describe('updateNotificationSettingsSchema', () => {
    it('accepts an empty object (all fields optional)', () => {
      expect(updateNotificationSettingsSchema.safeParse({}).success).toBe(true);
    });

    it('accepts a partial update of booleans', () => {
      const result = updateNotificationSettingsSchema.safeParse({
        allEnabled: true,
        newConnections: false,
      });
      expect(result.success).toBe(true);
    });

    it('rejects a non-boolean value for a toggle', () => {
      const result = updateNotificationSettingsSchema.safeParse({ allEnabled: 'yes' });
      expect(result.success).toBe(false);
    });
  });

  describe('updateInterestsSchema', () => {
    // PUT /settings/interests REPLACES the set, so [] is the legitimate
    // "clear all my interests" the Communities & Feed screen sends when the
    // user deselects every chip — not a validation error.
    it('accepts an empty topics array as a full clear', () => {
      expect(updateInterestsSchema.safeParse({ topics: [] }).success).toBe(true);
    });

    it('accepts a single topic (no minimum-of-3 gate, unlike onboarding)', () => {
      expect(updateInterestsSchema.safeParse({ topics: ['design'] }).success).toBe(true);
    });

    it('rejects a missing topics field', () => {
      expect(updateInterestsSchema.safeParse({}).success).toBe(false);
    });
  });
});
