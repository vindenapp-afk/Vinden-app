import {
  createConnectionSchema,
  updateConnectionSchema,
  listConnectionsSchema,
} from './connection.schema';

describe('connection.schema', () => {
  describe('createConnectionSchema', () => {
    it('accepts a valid uuid targetUserId', () => {
      const result = createConnectionSchema.safeParse({
        targetUserId: '019f36bc-357b-7cda-9bf9-601b4f30c6b4',
      });
      expect(result.success).toBe(true);
    });

    it('rejects a non-uuid targetUserId', () => {
      const result = createConnectionSchema.safeParse({ targetUserId: 'not-a-uuid' });
      expect(result.success).toBe(false);
    });

    it('rejects a missing targetUserId', () => {
      const result = createConnectionSchema.safeParse({});
      expect(result.success).toBe(false);
    });
  });

  describe('updateConnectionSchema', () => {
    it.each(['accept', 'decline', 'withdraw'])('accepts action=%s', (action) => {
      expect(updateConnectionSchema.safeParse({ action }).success).toBe(true);
    });

    it('rejects an unknown action', () => {
      expect(updateConnectionSchema.safeParse({ action: 'ignore' }).success).toBe(false);
    });

    it('rejects a missing action', () => {
      expect(updateConnectionSchema.safeParse({}).success).toBe(false);
    });
  });

  describe('listConnectionsSchema', () => {
    it('accepts an empty query', () => {
      expect(listConnectionsSchema.safeParse({}).success).toBe(true);
    });

    it.each(['pending', 'accepted', 'blocked'])('accepts state=%s', (state) => {
      expect(listConnectionsSchema.safeParse({ state }).success).toBe(true);
    });

    it('rejects an invalid state', () => {
      expect(listConnectionsSchema.safeParse({ state: 'archived' }).success).toBe(false);
    });

    it('rejects a non-uuid cursor', () => {
      expect(listConnectionsSchema.safeParse({ cursor: 'not-a-uuid' }).success).toBe(false);
    });

    it('accepts a valid uuid cursor', () => {
      const result = listConnectionsSchema.safeParse({
        cursor: '019f36bc-357b-7cda-9bf9-601b4f30c6b4',
      });
      expect(result.success).toBe(true);
    });
  });
});
