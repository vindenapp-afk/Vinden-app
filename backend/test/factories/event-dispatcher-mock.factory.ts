export function createMockEventDispatcher() {
  return { emit: jest.fn().mockResolvedValue(undefined), record: jest.fn().mockResolvedValue(undefined) };
}

export type MockEventDispatcher = ReturnType<typeof createMockEventDispatcher>;
