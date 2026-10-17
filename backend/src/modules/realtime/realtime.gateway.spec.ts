import { RealtimeGateway, RealtimeSocketData } from './realtime.gateway';

function makeMocks() {
  const sessionTokens = {
    verifySessionToken: jest.fn(),
  };
  const prisma: any = {
    user: { findUnique: jest.fn(), update: jest.fn() },
  };
  const config = { get: jest.fn().mockReturnValue('redis://localhost:6379') };
  const emitter = {
    registerServer: jest.fn(),
    emitToConversation: jest.fn(),
  };
  const messaging: any = {
    resolveAccess: jest.fn(),
  };
  const flow: any = {
    sendMessage: jest.fn(),
    advanceDelivered: jest.fn(),
  };
  const rateLimiter = {
    check: jest.fn().mockResolvedValue({ allowed: true, remaining: 29 }),
  };
  const redis: any = {
    set: jest.fn().mockResolvedValue('OK'),
    del: jest.fn(),
    get: jest.fn(),
  };

  const metrics: any = {
    wsConnections: { inc: jest.fn(), dec: jest.fn() },
  };

  const gateway = new RealtimeGateway(
    sessionTokens as any,
    prisma,
    config as any,
    emitter as any,
    messaging,
    flow,
    rateLimiter as any,
    metrics,
    redis,
  );

  const rooms = new Map<string, Set<string>>();
  const server: any = {
    sockets: { adapter: { rooms } },
  };
  (gateway as any).server = server;

  return {
    gateway,
    sessionTokens,
    prisma,
    config,
    emitter,
    messaging,
    flow,
    rateLimiter,
    redis,
    rooms,
  };
}

function makeSocket(data: Partial<RealtimeSocketData> = {}): any {
  const joined = new Set<string>();
  const left = new Set<string>();
  return {
    id: 'sock-1',
    handshake: { auth: { token: 'test-token' } },
    data: { ...data },
    join: jest.fn((room: string) => joined.add(room)),
    leave: jest.fn((room: string) => left.add(room)),
    emit: jest.fn(),
    disconnect: jest.fn(),
    _joined: joined,
    _left: left,
  };
}

describe('RealtimeGateway.handleConnection', () => {
  it('rejects a connection with no token', async () => {
    const { gateway } = makeMocks();
    const client: any = { id: 's1', handshake: { auth: {} }, disconnect: jest.fn() };
    await gateway.handleConnection(client);
    expect(client.disconnect).toHaveBeenCalledWith(true);
  });

  it('rejects when Clerk token is invalid', async () => {
    const { gateway, sessionTokens } = makeMocks();
    sessionTokens.verifySessionToken.mockRejectedValue(new Error('bad'));
    const client = makeSocket();
    await gateway.handleConnection(client);
    expect(client.disconnect).toHaveBeenCalledWith(true);
  });

  it('tells the client a dependency is down (not "invalid token") when the user lookup cannot reach the database', async () => {
    const { Prisma } = jest.requireActual('@prisma/client');
    const { gateway, sessionTokens, prisma } = makeMocks();
    sessionTokens.verifySessionToken.mockResolvedValue({ sub: 'clerk_1', sessionId: 's1' });
    prisma.user.findUnique.mockRejectedValue(
      new Prisma.PrismaClientInitializationError("Can't reach database server", '6.0.0', 'P1001'),
    );
    const client = makeSocket();

    await gateway.handleConnection(client);

    expect(client.emit).toHaveBeenCalledWith('ERROR', { code: 'service_unavailable' });
    expect(client.disconnect).toHaveBeenCalledWith(true);
  });

  it('records the session id on an admitted socket (so logout can evict it)', async () => {
    const { gateway, sessionTokens, prisma } = makeMocks();
    sessionTokens.verifySessionToken.mockResolvedValue({ sub: 'clerk_1', sessionId: 'sess-7' });
    prisma.user.findUnique.mockResolvedValue({
      id: 'u1',
      accountStatus: 'active',
      isOnboardingComplete: true,
    });
    const client = makeSocket();

    await gateway.handleConnection(client);

    expect(client.data.sessionId).toBe('sess-7');
  });

  it('rejects when no user found (webhook race)', async () => {
    const { gateway, sessionTokens, prisma } = makeMocks();
    sessionTokens.verifySessionToken.mockResolvedValue({ sub: 'clerk_1' });
    prisma.user.findUnique.mockResolvedValue(null);
    const client = makeSocket();
    await gateway.handleConnection(client);
    expect(client.disconnect).toHaveBeenCalledWith(true);
  });

  it('rejects a pending_deletion user', async () => {
    const { gateway, sessionTokens, prisma } = makeMocks();
    sessionTokens.verifySessionToken.mockResolvedValue({ sub: 'clerk_1' });
    prisma.user.findUnique.mockResolvedValue({
      id: 'u1',
      accountStatus: 'pending_deletion',
      isOnboardingComplete: true,
    });
    const client = makeSocket();
    await gateway.handleConnection(client);
    expect(client.disconnect).toHaveBeenCalledWith(true);
  });

  it('rejects a suspended user', async () => {
    const { gateway, sessionTokens, prisma } = makeMocks();
    sessionTokens.verifySessionToken.mockResolvedValue({ sub: 'clerk_1' });
    prisma.user.findUnique.mockResolvedValue({
      id: 'u1',
      accountStatus: 'suspended',
      isOnboardingComplete: true,
    });
    const client = makeSocket();
    await gateway.handleConnection(client);
    expect(client.disconnect).toHaveBeenCalledWith(true);
  });

  it('rejects a user who has not completed onboarding', async () => {
    const { gateway, sessionTokens, prisma } = makeMocks();
    sessionTokens.verifySessionToken.mockResolvedValue({ sub: 'clerk_1' });
    prisma.user.findUnique.mockResolvedValue({
      id: 'u1',
      accountStatus: 'active',
      isOnboardingComplete: false,
    });
    const client = makeSocket();
    await gateway.handleConnection(client);
    expect(client.disconnect).toHaveBeenCalledWith(true);
  });

  it('admits an active, onboarded user: joins user room and sets presence', async () => {
    const { gateway, sessionTokens, prisma, redis } = makeMocks();
    sessionTokens.verifySessionToken.mockResolvedValue({ sub: 'clerk_1' });
    prisma.user.findUnique.mockResolvedValue({
      id: 'u1',
      accountStatus: 'active',
      isOnboardingComplete: true,
    });
    const client = makeSocket();
    await gateway.handleConnection(client);
    expect(client.disconnect).not.toHaveBeenCalled();
    expect(client.data.userId).toBe('u1');
    expect(client.join).toHaveBeenCalledWith('user:u1');
    expect(redis.set).toHaveBeenCalledWith('presence:u1', 'online', 'EX', 60);
  });
});

describe('RealtimeGateway WS handlers', () => {
  it('CONVERSATION_OPEN joins the conversation room on access', async () => {
    const { gateway, messaging } = makeMocks();
    messaging.resolveAccess.mockResolvedValue({ participant: {} });
    const client = makeSocket({ userId: 'u1' });
    const res = await gateway.handleConversationOpen(client, { conversationId: 'c1' });
    expect(client.join).toHaveBeenCalledWith('conversation:c1');
    expect(res.event).toBe('CONVERSATION_OPENED');
  });

  it('CONVERSATION_OPEN returns ERROR on forbidden', async () => {
    const { gateway, messaging } = makeMocks();
    messaging.resolveAccess.mockRejectedValue(new Error('nope'));
    const client = makeSocket({ userId: 'u1' });
    const res = await gateway.handleConversationOpen(client, { conversationId: 'c1' });
    expect(res.event).toBe('ERROR');
    expect(res.data.code).toBe('forbidden');
  });

  it('NEW_MESSAGE_SUBMIT returns slow_down when rate limited', async () => {
    const { gateway, rateLimiter } = makeMocks();
    rateLimiter.check.mockResolvedValue({ allowed: false, remaining: 0 });
    const client = makeSocket({ userId: 'u1' });
    const res = await gateway.handleNewMessage(client, {
      conversationId: 'c1',
      contentType: 'text',
      contentBody: 'hi',
    });
    expect(res.event).toBe('ERROR');
    expect(res.data.code).toBe('slow_down');
  });

  it('TYPING_START throttles to one frame per 2s', async () => {
    const { gateway, redis, emitter, messaging } = makeMocks();
    messaging.resolveAccess.mockResolvedValue({ participant: {} });
    redis.get.mockResolvedValue(null); // membership cache miss
    redis.set
      .mockResolvedValueOnce('ok') // membership write
      .mockResolvedValueOnce('OK') // throttle first call OK
      .mockResolvedValueOnce(null); // throttle second call blocked

    const client = makeSocket({ userId: 'u1' });

    await (gateway as any).emitTyping(client, 'c1', true);
    expect(emitter.emitToConversation).toHaveBeenCalledTimes(1);

    // Second call within the 2s throttle window
    redis.get.mockResolvedValue('ok'); // cached membership
    await (gateway as any).emitTyping(client, 'c1', true);
    expect(emitter.emitToConversation).toHaveBeenCalledTimes(1); // still 1
  });
});
