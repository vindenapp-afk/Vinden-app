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
