import { ConnectionsController } from './connections.controller';
import { ConnectionsService } from './connections.service';

describe('ConnectionsController', () => {
  let controller: ConnectionsController;
  let service: jest.Mocked<ConnectionsService>;
  const user = { userId: 'user-1' } as any;

  beforeEach(() => {
    service = {
      requestConnection: jest.fn().mockResolvedValue({ id: 'conn-1' }),
      updateConnection: jest.fn().mockResolvedValue({ success: true, state: 'accepted' }),
      removeConnection: jest.fn().mockResolvedValue({ success: true }),
      listConnections: jest.fn().mockResolvedValue({ connections: [] }),
      blockUser: jest.fn().mockResolvedValue({ success: true, state: 'blocked' }),
      unblockUser: jest.fn().mockResolvedValue({ success: true }),
    } as any;
    controller = new ConnectionsController(service);
  });

  it('delegates requestConnection with the caller userId and body', async () => {
    const body = { targetUserId: 'user-2' } as any;
    const result = await controller.requestConnection(user, body);

    expect(service.requestConnection).toHaveBeenCalledWith('user-1', body);
    expect(result).toEqual({ id: 'conn-1' });
  });

  it('delegates updateConnection with the caller userId, id param, and body', async () => {
    const body = { action: 'accept' } as any;
    await controller.updateConnection(user, 'conn-1', body);

    expect(service.updateConnection).toHaveBeenCalledWith('user-1', 'conn-1', body);
  });

  it('delegates removeConnection with the caller userId and id param', async () => {
    await controller.removeConnection(user, 'conn-1');

    expect(service.removeConnection).toHaveBeenCalledWith('user-1', 'conn-1');
  });

  it('delegates listConnections with the caller userId and query', async () => {
    const query = { state: 'pending' } as any;
    await controller.listConnections(user, query);

    expect(service.listConnections).toHaveBeenCalledWith('user-1', query);
  });

  it('delegates blockUser with the caller userId and target id param', async () => {
    await controller.blockUser(user, 'user-2');

    expect(service.blockUser).toHaveBeenCalledWith('user-1', 'user-2');
  });

  it('delegates unblockUser with the caller userId and target id param', async () => {
    await controller.unblockUser(user, 'user-2');

    expect(service.unblockUser).toHaveBeenCalledWith('user-1', 'user-2');
  });
});
