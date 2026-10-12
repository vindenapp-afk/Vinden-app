import { ProfileController } from './profile.controller';
import { ProfileService } from './profile.service';

describe('ProfileController', () => {
  let controller: ProfileController;
  let service: jest.Mocked<ProfileService>;
  const user = { userId: 'user-1' } as any;

  beforeEach(() => {
    service = {
      getProfileByUsername: jest.fn().mockResolvedValue({ user: {}, connectionState: 'none' }),
      getTimelineActivities: jest.fn().mockResolvedValue({ activities_log: [] }),
      getUserPosts: jest.fn().mockResolvedValue({ items: [], nextCursor: undefined }),
      updateProfile: jest.fn().mockResolvedValue({ id: 'user-1' }),
      addExperience: jest.fn().mockResolvedValue({ id: 'exp-1' }),
      deleteExperience: jest.fn().mockResolvedValue({ success: true }),
      addEducation: jest.fn().mockResolvedValue({ id: 'edu-1' }),
      deleteEducation: jest.fn().mockResolvedValue({ success: true }),
      addSkill: jest.fn().mockResolvedValue({ skill: 'Rust' }),
      deleteSkill: jest.fn().mockResolvedValue({ success: true }),
      addSocialLink: jest.fn().mockResolvedValue({ platform: 'github' }),
      deleteSocialLink: jest.fn().mockResolvedValue({ success: true }),
    } as any;
    controller = new ProfileController(service);
  });

  it('delegates getProfile with username and viewer userId', async () => {
    const result = await controller.getProfile('jane', user);

    expect(service.getProfileByUsername).toHaveBeenCalledWith('jane', 'user-1');
    expect(result).toEqual({ user: {}, connectionState: 'none' });
  });

  it('delegates getTimelineActivities with username and cursor', async () => {
    await controller.getTimelineActivities('jane', user, 'cursor-1');

    expect(service.getTimelineActivities).toHaveBeenCalledWith('jane', 'user-1', 'cursor-1');
  });

  it('delegates getTimelineActivities with an undefined cursor when omitted', async () => {
    await controller.getTimelineActivities('jane', user, undefined);

    expect(service.getTimelineActivities).toHaveBeenCalledWith('jane', 'user-1', undefined);
  });

  it('delegates getUserPosts with username, viewer userId, and query', async () => {
    const query = { limit: 20 } as any;
    await controller.getUserPosts('jane', user, query);

    expect(service.getUserPosts).toHaveBeenCalledWith('jane', 'user-1', query);
  });

  it('delegates updateProfile with the caller userId and body', async () => {
    const body = { headline: 'hi' } as any;
    await controller.updateProfile(user, body);

    expect(service.updateProfile).toHaveBeenCalledWith('user-1', body);
  });

  it('delegates addExperience with the caller userId and body', async () => {
    const body = { jobTitle: 'Engineer' } as any;
    await controller.addExperience(user, body);

    expect(service.addExperience).toHaveBeenCalledWith('user-1', body);
  });

  it('delegates deleteExperience with the caller userId and id param', async () => {
    await controller.deleteExperience(user, 'exp-1');

    expect(service.deleteExperience).toHaveBeenCalledWith('user-1', 'exp-1');
  });

  it('delegates addEducation with the caller userId and body', async () => {
    const body = { institution: 'Hatch U' } as any;
    await controller.addEducation(user, body);

    expect(service.addEducation).toHaveBeenCalledWith('user-1', body);
  });

  it('delegates deleteEducation with the caller userId and id param', async () => {
    await controller.deleteEducation(user, 'edu-1');

    expect(service.deleteEducation).toHaveBeenCalledWith('user-1', 'edu-1');
  });

  it('delegates addSkill with the caller userId and body', async () => {
    const body = { skill: 'Rust' } as any;
    await controller.addSkill(user, body);

    expect(service.addSkill).toHaveBeenCalledWith('user-1', body);
  });

  it('delegates deleteSkill with the caller userId and skill param', async () => {
    await controller.deleteSkill(user, 'Rust');

    expect(service.deleteSkill).toHaveBeenCalledWith('user-1', 'Rust');
  });

  it('delegates addSocialLink with the caller userId and body', async () => {
    const body = { platform: 'github', url: 'https://x.com' } as any;
    await controller.addSocialLink(user, body);

    expect(service.addSocialLink).toHaveBeenCalledWith('user-1', body);
  });

  it('delegates deleteSocialLink with the caller userId and platform param', async () => {
    await controller.deleteSocialLink(user, 'github');

    expect(service.deleteSocialLink).toHaveBeenCalledWith('user-1', 'github');
  });
});
