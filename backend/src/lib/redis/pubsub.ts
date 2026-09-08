import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { CACHE_REDIS, PUBSUB_SUB_REDIS } from './redis.provider';
import Redis from 'ioredis';

export type PubSubHandler = (message: any) => void;

@Injectable()
export class PubSubService implements OnModuleDestroy {
  private handlers = new Map<string, Set<PubSubHandler>>();

  constructor(
    @Inject(CACHE_REDIS) private pubRedis: Redis,
    @Inject(PUBSUB_SUB_REDIS) private subRedis: Redis,
  ) {
    this.subRedis.on('message', (channel, messageStr) => {
      const channelHandlers = this.handlers.get(channel);
      if (channelHandlers) {
        let msg;
        try {
          msg = JSON.parse(messageStr);
        } catch {
          msg = messageStr;
        }
        for (const handler of channelHandlers) {
          handler(msg);
        }
      }
    });
  }

  async publish(channel: string, message: any): Promise<number> {
    const msgStr = typeof message === 'string' ? message : JSON.stringify(message);
    return this.pubRedis.publish(channel, msgStr);
  }

  async subscribe(channel: string, handler: PubSubHandler): Promise<void> {
    let channelHandlers = this.handlers.get(channel);
    if (!channelHandlers) {
      channelHandlers = new Set();
      this.handlers.set(channel, channelHandlers);
      await this.subRedis.subscribe(channel);
    }
    channelHandlers.add(handler);
  }

  async unsubscribe(channel: string, handler?: PubSubHandler): Promise<void> {
    const channelHandlers = this.handlers.get(channel);
    if (channelHandlers) {
      if (handler) {
        channelHandlers.delete(handler);
      }
      if (!handler || channelHandlers.size === 0) {
        this.handlers.delete(channel);
        await this.subRedis.unsubscribe(channel);
      }
    }
  }

  onModuleDestroy() {
    this.subRedis.disconnect();
  }
}
