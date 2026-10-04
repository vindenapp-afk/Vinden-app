import { MediaService } from './media.service';
import { PrismaService } from '../../lib/db/prisma.service';
import { StorageService } from '../../lib/storage/storage.service';
import { EventDispatcher } from '../../lib/queue/event-dispatcher.service';
import { DomainEvent } from '../../lib/domain';

describe('Upload completion recovery', () => {
  function setup(status = 'pending') {
    const asset = {
      id: 'asset',
      ownerUserId: 'owner',
      status,
      kind: 'post_media',
      contentType: 'image/png',
      byteSize: 4,
      storageKey: 'object',
      cdnUrl: 'https://media.test/object',
    };
    const update = jest.fn(async ({ data }) => {
      Object.assign(asset, data);
      return asset;
    });
    const prisma = { mediaAsset: { findUnique: jest.fn(async () => asset), update } };
    const storage = {
      headObject: jest.fn(async () => ({ contentType: 'image/png', contentLength: 4 })),
    };
    const dispatcher = { emit: jest.fn(async (_event: DomainEvent) => {}) };
    const service = new MediaService(
      storage as unknown as StorageService,
      prisma as unknown as PrismaService,
      dispatcher as unknown as EventDispatcher,
    );
    return { asset, update, storage, dispatcher, service };
  }
  it('retains pending state when durable dispatch fails and retries with a stable event ID', async () => {
    const ctx = setup();
    ctx.dispatcher.emit.mockRejectedValueOnce(new Error('journal unavailable'));
    await expect(ctx.service.completeUpload('owner', 'asset')).rejects.toThrow('journal unavailable');
    expect(ctx.asset.status).toBe('pending');
    await expect(ctx.service.completeUpload('owner', 'asset')).resolves.toEqual({
      cdnUrl: ctx.asset.cdnUrl,
    });
    expect(ctx.dispatcher.emit.mock.calls.map(([event]) => event.event_id)).toEqual([
      'asset',
      'asset',
    ]);
    expect(ctx.asset.status).toBe('ready');
  });
  it('does not acknowledge readiness before enqueue resolves', async () => {
    const ctx = setup();
    let release!: () => void;
    ctx.dispatcher.emit.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const completion = ctx.service.completeUpload('owner', 'asset');
    await new Promise((resolve) => setImmediate(resolve));
    expect(ctx.asset.status).toBe('pending');
    release();
    await completion;
    expect(ctx.asset.status).toBe('ready');
  });
  it('rejects failed assets and marks an oversized stored object failed', async () => {
    const failed = setup('failed');
    await expect(failed.service.completeUpload('owner', 'asset')).rejects.toThrow(
      'failed validation',
    );
    expect(failed.dispatcher.emit).not.toHaveBeenCalled();
    const oversized = setup();
    oversized.storage.headObject.mockResolvedValue({
      contentType: 'image/png',
      contentLength: 50_000_001,
    });
    await expect(oversized.service.completeUpload('owner', 'asset')).rejects.toThrow('size');
    expect(oversized.asset.status).toBe('failed');
    expect(oversized.dispatcher.emit).not.toHaveBeenCalled();
  });
});
