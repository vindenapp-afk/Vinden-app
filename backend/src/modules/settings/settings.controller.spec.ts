import { Reflector } from '@nestjs/core';
import { SettingsController } from './settings.controller';
import { SettingsService } from './settings.service';
import { ALLOW_PENDING_DELETION_KEY } from '../../common/decorators/allow-pending-deletion.decorator';

describe('SettingsController', () => {
  let controller: SettingsController;
  let service: jest.Mocked<SettingsService>;
  const user = { userId: 'user-1' } as any;

  beforeEach(() => {
    service = {
      getNotificationSettings: jest.fn().mockResolvedValue({ allEnabled: true }),
      updateNotificationSettings: jest.fn().mockResolvedValue({ allEnabled: false }),
      updateInterests: jest.fn().mockResolvedValue({ success: true }),
      removeInterest: jest.fn().mockResolvedValue({ success: true }),
      exportAccountData: jest.fn().mockResolvedValue({ success: true }),
      requestAccountDeletion: jest.fn().mockResolvedValue({ success: true }),
      cancelAccountDeletion: jest.fn().mockResolvedValue({ success: true }),
    } as any;
    controller = new SettingsController(service);
  });

  it('delegates getNotificationSettings with the caller userId', async () => {
    await controller.getNotificationSettings(user);

    expect(service.getNotificationSettings).toHaveBeenCalledWith('user-1');
  });

  it('delegates updateNotificationSettings with the caller userId and body', async () => {
    const body = { allEnabled: false } as any;
    await controller.updateNotificationSettings(user, body);

    expect(service.updateNotificationSettings).toHaveBeenCalledWith('user-1', body);
  });

  it('delegates updateInterests with the caller userId and body', async () => {
    const body = { topics: ['a'] } as any;
    await controller.updateInterests(user, body);

    expect(service.updateInterests).toHaveBeenCalledWith('user-1', body);
  });

  it('delegates removeInterest with the caller userId and topicName param', async () => {
    await controller.removeInterest(user, 'design');

    expect(service.removeInterest).toHaveBeenCalledWith('user-1', 'design');
  });

  it('delegates exportAccountData with the caller userId', async () => {
    await controller.exportAccountData(user);

    expect(service.exportAccountData).toHaveBeenCalledWith('user-1');
  });

  it('delegates requestAccountDeletion with the caller userId', async () => {
    await controller.requestAccountDeletion(user);

    expect(service.requestAccountDeletion).toHaveBeenCalledWith('user-1');
  });

  it('delegates cancelAccountDeletion with the caller userId', async () => {
    await controller.cancelAccountDeletion(user);

    expect(service.cancelAccountDeletion).toHaveBeenCalledWith('user-1');
  });

  it('marks cancelAccountDeletion reachable by a pending_deletion account', () => {
    const reflector = new Reflector();
    const allowed = reflector.get(ALLOW_PENDING_DELETION_KEY, controller.cancelAccountDeletion);

    expect(allowed).toBe(true);
  });

  it('does not mark other routes reachable by a pending_deletion account', () => {
    const reflector = new Reflector();
    const allowed = reflector.get(ALLOW_PENDING_DELETION_KEY, controller.requestAccountDeletion);

    expect(allowed).toBeUndefined();
  });
});
