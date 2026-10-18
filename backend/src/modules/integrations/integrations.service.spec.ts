import { IntegrationsService } from './integrations.service';
describe('IntegrationsService', () => {
  function setup() {
    const prisma = {
      linkedProfile: {
        findMany: jest.fn().mockResolvedValue([]),
        deleteMany: jest.fn(),
        upsert: jest.fn(),
      },
    };
    const redis = { set: jest.fn(), getdel: jest.fn().mockResolvedValue(null) };
    const values: Record<string, string> = {
      INTEGRATIONS_WEB_ORIGIN: 'https://app.example.com',
      GITHUB_OAUTH_CLIENT_ID: 'client',
      GITHUB_OAUTH_CLIENT_SECRET: 'secret',
    };
    const service = new IntegrationsService(
      prisma as any,
      { get: (key: string) => values[key] } as any,
      redis as any,
    );
    return { service, prisma, redis, values };
  }
  it('returns configured providers without fabricated connections', async () => {
    const { service } = setup();
    expect((await service.list('user')).items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'github', configured: true, connection: null }),
        expect.objectContaining({ key: 'figma', configured: false, connection: null }),
      ]),
    );
  });
  it('binds expiring state to the authenticated user and uses PKCE', async () => {
    const { service, redis } = setup();
    const result = await service.start('user-a', 'github');
    const url = new URL(result.url);
    expect(url.origin).toBe('https://github.com');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('redirect_uri')).toBe(
      'https://app.example.com/settings/integrations',
    );
    expect(redis.set).toHaveBeenCalledWith(
      `integration-oauth:user-a:${result.state}`,
      expect.any(String),
      'EX',
      600,
    );
    expect(url.searchParams.has('client_secret')).toBe(false);
  });
  it('rejects unsupported providers and missing credentials', async () => {
    const { service, redis } = setup();
    await expect(service.start('user', '__proto__')).rejects.toThrow('Unsupported integration');
    await expect(service.start('user', 'figma')).rejects.toThrow('not configured');
    expect(redis.set).not.toHaveBeenCalled();
  });
  it('rejects an expired, replayed or another user state before provider exchange', async () => {
    const { service, redis, prisma } = setup();
    await expect(service.complete('user-b', 'state', 'code')).rejects.toThrow('expired');
    expect(redis.getdel).toHaveBeenCalledWith('integration-oauth:user-b:state');
    expect(prisma.linkedProfile.upsert).not.toHaveBeenCalled();
  });
  it('scopes disconnect to the authenticated user', async () => {
    const { service, prisma } = setup();
    await service.disconnect('user-a', 'github');
    expect(prisma.linkedProfile.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'user-a', provider: 'github' },
    });
  });
});
