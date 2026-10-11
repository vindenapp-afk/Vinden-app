import { RealtimeEmitter } from './realtime-emitter.service';
import Redis from 'ioredis';
import { Server } from 'socket.io';

it('stops best-effort emissions when the gateway begins shutdown', () => {
  const emit = jest.fn();
  const server = { to: jest.fn(() => ({ emit, except: jest.fn(() => ({ emit })) })) };
  const emitter = new RealtimeEmitter({} as Redis);
  emitter.registerServer(server as unknown as Server);
  emitter.emitToUser('user', 'NOTIFICATION_NEW', {});
  expect(emit).toHaveBeenCalledTimes(1);
  emitter.onModuleDestroy();
  emitter.emitToUser('user', 'NOTIFICATION_NEW', {});
  emitter.emitToConversation('conversation', 'TYPING', {});
  expect(emit).toHaveBeenCalledTimes(1);
});

describe('RealtimeEmitter — session eviction', () => {
  const mk = (sockets: Array<{ data: { sessionId?: string }; disconnect: jest.Mock }>) => {
    const emitter = new RealtimeEmitter({} as any);
    const left: string[] = [];
    const inRoom = jest.fn().mockReturnValue({
      fetchSockets: jest.fn().mockResolvedValue(sockets),
      socketsLeave: jest.fn((room: string) => left.push(room)),
    });
    emitter.registerServer({ in: inRoom } as any);
    return { emitter, inRoom, left };
  };

  it('disconnects only sockets that belong to the revoked session', async () => {
    const a = { data: { sessionId: 's1' }, disconnect: jest.fn() };
    const b = { data: { sessionId: 's2' }, disconnect: jest.fn() };
    const { emitter, inRoom } = mk([a, b]);

    expect(await emitter.disconnectUser('u1', 's1')).toBe(1);
    expect(inRoom).toHaveBeenCalledWith('user:u1');
    expect(a.disconnect).toHaveBeenCalledWith(true);
    expect(b.disconnect).not.toHaveBeenCalled();
  });

  it('disconnects every socket when no session is given (suspension/deletion)', async () => {
    const a = { data: { sessionId: 's1' }, disconnect: jest.fn() };
    const b = { data: {}, disconnect: jest.fn() };
    const { emitter } = mk([a, b]);

    expect(await emitter.disconnectUser('u1')).toBe(2);
  });

  it("removes a user's sockets from a conversation room", () => {
    const { emitter, left } = mk([]);
    emitter.evictFromConversation('u1', 'c9');
    expect(left).toEqual(['conversation:c9']);
  });

  it('is a no-op before the gateway registers a server', async () => {
    const emitter = new RealtimeEmitter({} as any);
    expect(await emitter.disconnectUser('u1')).toBe(0);
    expect(() => emitter.evictFromConversation('u1', 'c1')).not.toThrow();
  });
});
