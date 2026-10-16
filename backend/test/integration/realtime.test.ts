import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { io as ioc, Socket } from 'socket.io-client';
import { setupTestContainers } from '../setup/test-containers';
import { generateId } from '../../src/lib/db/id.helper';
import { SessionTokenService } from '../../src/lib/auth/session-token.service';
import { PrismaService } from '../../src/lib/db/prisma.service';
import { MessagingService } from '../../src/modules/messaging';

/**
 * Real-time WS transport (WS8.3). Drives an actual socket.io-client against a
 * listening Nest app: handshake auth, NEW_MESSAGE_SUBMIT → MESSAGE_NEW delivery
 * + ack, typing fan-out, the handshake rejection matrix, and — the Stage-4 exit
 * gate — cross-node delivery through the Redis adapter (two apps, one Redis).
 */
describe('Realtime WS (Integration)', () => {
  let app: INestApplication;
  let app2: INestApplication;
  let containers: any;
  let prisma: PrismaService;

  const TA = 'clerk_ws_a';
  const TB = 'clerk_ws_b';
  const TPending = 'clerk_ws_pending';
  let userA: string;
  let userB: string;
  let userPending: string;
  let convId: string;

  const clerkMock = {
    verifySessionToken: jest.fn(async (token: string) => ({
      sub: token,
      email: `${token}@hatch.app`,
      sessionId: `sess_${token}`,
    })),
    getUser: jest.fn(),
    listUserSessions: jest.fn().mockResolvedValue({ data: [] }),
    revokeSession: jest.fn().mockResolvedValue({}),
  };

  async function bootApp(): Promise<INestApplication> {
    const { AppModule } = await import('../../src/app.module');
    const moduleFixture: TestingModule = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SessionTokenService)
      .useValue(clerkMock)
      .compile();
    const a = moduleFixture.createNestApplication();
    await a.init();
    await a.listen(0); // random free port; brings up the WS server
    return a;
  }

  const urlOf = (a: INestApplication) => {
    const addr: any = a.getHttpServer().address();
    return `http://127.0.0.1:${addr.port}`;
  };

  function client(a: INestApplication, token: string): Socket {
    return ioc(urlOf(a), {
      auth: { token },
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
    });
  }

  const waitConnect = (s: Socket) =>
    new Promise<void>((res, rej) => {
      s.on('connect', () => res());
      s.on('connect_error', (e) => rej(e));
    });

  /**
   * The client 'connect' event fires at the transport layer, before the
   * server's async handleConnection (Clerk verify + DB lookup + room join)
   * finishes attaching identity. Settle briefly so `client.data.userId` and the
   * user-room membership are in place before we emit an authenticated frame.
   */
  const settle = (ms = 400) => new Promise((r) => setTimeout(r, ms));

  const waitDisconnect = (s: Socket, ms = 2000) =>
    new Promise<boolean>((res) => {
      if (s.disconnected && s.active === false) return res(true);
      const t = setTimeout(() => res(false), ms);
      s.on('disconnect', () => {
        clearTimeout(t);
        res(true);
      });
    });

  const waitEvent = <T = any>(s: Socket, event: string, ms = 3000) =>
    new Promise<T>((res, rej) => {
      const t = setTimeout(() => rej(new Error(`timeout waiting for ${event}`)), ms);
      s.once(event, (payload: T) => {
        clearTimeout(t);
        res(payload);
      });
    });

  /**
   * Nest emits a handler's returned `{ event, data }` WsResponse as an *event*
   * (not an ack callback), so we emit and race the possible response events,
   * resolving `{ event, payload }` on whichever fires first.
   */
  const emitExpect = (s: Socket, event: string, data: any, responses: string[], ms = 4000) =>
    new Promise<{ event: string; payload: any }>((res, rej) => {
      const handlers: [string, (p: any) => void][] = [];
      const cleanup = () => {
        clearTimeout(t);
        for (const [r, h] of handlers) s.off(r, h);
      };
      const t = setTimeout(() => {
        cleanup();
        rej(new Error(`timeout waiting for one of [${responses.join(', ')}] after ${event}`));
      }, ms);
      for (const r of responses) {
        const h = (payload: any) => {
          cleanup();
          res({ event: r, payload });
        };
        s.once(r, h);
        handlers.push([r, h]);
      }
      s.emit(event, data);
    });

  beforeAll(async () => {
    process.env.LINK_PREVIEW_ENABLED = 'false';
    containers = await setupTestContainers();

    app = await bootApp();
    prisma = app.get(PrismaService);

    userA = generateId();
    userB = generateId();
    userPending = generateId();
    await prisma.user.createMany({
      data: [
        {
          id: userA,
          authSubject: TA,
          primaryEmail: 'a@h.app',
          accountStatus: 'active',
          isOnboardingComplete: true,
          firstName: 'Aya',
        },
        {
          id: userB,
          authSubject: TB,
          primaryEmail: 'b@h.app',
          accountStatus: 'active',
          isOnboardingComplete: true,
          firstName: 'Ben',
        },
        {
          id: userPending,
          authSubject: TPending,
          primaryEmail: 'p@h.app',
          accountStatus: 'active',
          isOnboardingComplete: false,
        },
      ],
    });

    const messaging = app.get(MessagingService);
    const dm = await messaging.startDirect(userA, userB);
    convId = dm.conversation.id;
  }, 120000);

  afterAll(async () => {
    if (app2) await app2.close();
    if (app) await app.close();
    if (containers) {
      await containers.pg.stop();
      await containers.redisCache.stop();
      await containers.redisQueue.stop();
    }
  });

  // ---- Handshake rejection matrix --------------------------------------

  describe('handshake', () => {
    it('admits an active, onboarded user', async () => {
      const s = client(app, TA);
      await waitConnect(s);
      expect(s.connected).toBe(true);
      s.close();
    });

    it('rejects a connection with no token', async () => {
      const s = ioc(urlOf(app), {
        auth: {},
        transports: ['websocket'],
        reconnection: false,
        forceNew: true,
      });
      await waitConnect(s).catch(() => undefined);
      expect(await waitDisconnect(s)).toBe(true);
      s.close();
    });

    it('rejects a user who has not completed onboarding', async () => {
      const s = client(app, TPending);
      await waitConnect(s).catch(() => undefined);
      expect(await waitDisconnect(s)).toBe(true);
      s.close();
    });
  });

  // ---- Message delivery -------------------------------------------------

  describe('message delivery', () => {
    it('delivers MESSAGE_NEW to the recipient and acks the sender', async () => {
      const a = client(app, TA);
      const b = client(app, TB);
      await Promise.all([waitConnect(a), waitConnect(b)]);
      await settle();

      const received = waitEvent(b, 'MESSAGE_NEW');
      const ack = await emitExpect(
        a,
        'NEW_MESSAGE_SUBMIT',
        {
          conversationId: convId,
          contentType: 'text',
          contentBody: 'hello over WS',
          clientGeneratedNonce: 'ws-nonce-1',
        },
        ['MESSAGE_ACK', 'ERROR'],
      );

      expect(ack.event).toBe('MESSAGE_ACK');
      expect(ack.payload.messageId).toBeDefined();

      const msg: any = await received;
      expect(msg.conversationId).toBe(convId);
      expect(msg.contentBody).toBe('hello over WS');
      expect(msg.id).toBe(ack.payload.messageId);

      a.close();
      b.close();
    });

    it('rejects an invalid message frame with an ERROR response', async () => {
      const a = client(app, TA);
      await waitConnect(a);
      await settle();
      const ack = await emitExpect(
        a,
        'NEW_MESSAGE_SUBMIT',
        { conversationId: convId, contentType: 'text', contentBody: '   ' }, // whitespace-only
        ['MESSAGE_ACK', 'ERROR'],
      );
      expect(ack.event).toBe('ERROR');
      expect(ack.payload.code).toBe('invalid_message');
      a.close();
    });
  });

  // ---- Typing indicators ------------------------------------------------

  describe('typing', () => {
    it('fans a TYPING frame to other open sockets but not the sender', async () => {
      const a = client(app, TA);
      const b = client(app, TB);
      await Promise.all([waitConnect(a), waitConnect(b)]);
      await settle();

      // Both join the conversation room.
      await emitExpect(a, 'CONVERSATION_OPEN', { conversationId: convId }, [
        'CONVERSATION_OPENED',
        'ERROR',
      ]);
      await emitExpect(b, 'CONVERSATION_OPEN', { conversationId: convId }, [
        'CONVERSATION_OPENED',
        'ERROR',
      ]);

      // Sender must NOT receive its own typing frame.
      let senderGotTyping = false;
      a.on('TYPING', () => (senderGotTyping = true));

      const bTyping = waitEvent(b, 'TYPING');
      a.emit('TYPING_START', { conversationId: convId });

      const frame: any = await bTyping;
      expect(frame.userId).toBe(userA);
      expect(frame.isTyping).toBe(true);
      expect(senderGotTyping).toBe(false);

      a.close();
      b.close();
    });
  });

  // ---- Cross-node delivery via the Redis adapter (exit gate) ------------

  describe('cross-node (Redis adapter)', () => {
    it('delivers a message sent on node 1 to a recipient connected on node 2', async () => {
      app2 = await bootApp(); // second API node, same Postgres + Redis

      const a = client(app, TA); // node 1
      const b = client(app2, TB); // node 2
      await Promise.all([waitConnect(a), waitConnect(b)]);
      await settle();

      const received = waitEvent(b, 'MESSAGE_NEW', 8000);
      await emitExpect(
        a,
        'NEW_MESSAGE_SUBMIT',
        {
          conversationId: convId,
          contentType: 'text',
          contentBody: 'cross-node hi',
          clientGeneratedNonce: 'ws-xnode-1',
        },
        ['MESSAGE_ACK', 'ERROR'],
      );

      const msg: any = await received;
      expect(msg.contentBody).toBe('cross-node hi');

      a.close();
      b.close();
    }, 30000);
  });
});
