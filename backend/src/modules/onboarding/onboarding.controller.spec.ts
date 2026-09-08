import { OnboardingController } from './onboarding.controller';
import { OnboardingService } from './onboarding.service';

describe('OnboardingController', () => {
  let controller: OnboardingController;
  let service: jest.Mocked<OnboardingService>;
  const user = { userId: 'user-1' } as any;

  beforeEach(() => {
    service = {
      updateProfileBase: jest.fn().mockResolvedValue({ nextStep: 2 }),
      setRole: jest.fn().mockResolvedValue({ nextStep: 3 }),
      setInterests: jest.fn().mockResolvedValue({ nextStep: 4 }),
      setCommunities: jest.fn().mockResolvedValue({ nextStep: 5 }),
      completeOnboarding: jest.fn().mockResolvedValue({ nextStep: 'done' }),
    } as any;
    controller = new OnboardingController(service);
  });

  it('delegates updateProfileBase with the caller userId and body', async () => {
    const body = { firstName: 'Jane' } as any;
    const result = await controller.updateProfileBase(user, body);

    expect(service.updateProfileBase).toHaveBeenCalledWith('user-1', body);
    expect(result).toEqual({ nextStep: 2 });
  });

  it('delegates setRole with the caller userId and body', async () => {
    const body = { role: 'student' } as any;
    const result = await controller.setRole(user, body);

    expect(service.setRole).toHaveBeenCalledWith('user-1', body);
    expect(result).toEqual({ nextStep: 3 });
  });

  it('delegates setInterests with the caller userId and body', async () => {
    const body = { topics: ['a', 'b', 'c'] } as any;
    const result = await controller.setInterests(user, body);

    expect(service.setInterests).toHaveBeenCalledWith('user-1', body);
    expect(result).toEqual({ nextStep: 4 });
  });

  it('delegates setCommunities with the caller userId and body', async () => {
    const body = { communityIds: ['c1'] } as any;
    const result = await controller.setCommunities(user, body);

    expect(service.setCommunities).toHaveBeenCalledWith('user-1', body);
    expect(result).toEqual({ nextStep: 5 });
  });

  it('delegates completeOnboarding with the caller userId', async () => {
    const result = await controller.completeOnboarding(user);

    expect(service.completeOnboarding).toHaveBeenCalledWith('user-1');
    expect(result).toEqual({ nextStep: 'done' });
  });
});
