describe('Google signing-key retrieval', () => {
  const originalFetch = global.fetch;
  const token = [
    Buffer.from(JSON.stringify({ alg: 'RS256', kid: 'test-key' })).toString('base64url'),
    Buffer.from('{}').toString('base64url'),
    'signature',
  ].join('.');

  beforeEach(() => {
    jest.resetModules();
    jest.useFakeTimers();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.useRealTimers();
  });

  it('shares concurrent requests and caches successful responses', async () => {
    let resolveFetch!: (response: Response) => void;
    const fetchMock = jest.fn().mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    global.fetch = fetchMock;
    const { verifyGoogleIdToken } = await import('./google-verify.util');
    const first = verifyGoogleIdToken(token, 'client');
    const second = verifyGoogleIdToken(token, 'client');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    resolveFetch(new Response(JSON.stringify({ keys: [] })));
    expect(await Promise.all([first, second])).toEqual([null, null]);
    expect(await verifyGoogleIdToken(token, 'client')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('aborts a stalled request after five seconds and permits recovery', async () => {
    let signal!: AbortSignal;
    const fetchMock = jest
      .fn()
      .mockImplementationOnce(
        (_url: string, options: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            signal = options.signal as AbortSignal;
            signal.addEventListener('abort', () => reject(new Error('request aborted')));
          }),
      )
      .mockResolvedValue(new Response(JSON.stringify({ keys: [] })));
    global.fetch = fetchMock;
    const { verifyGoogleIdToken } = await import('./google-verify.util');
    const result = expect(verifyGoogleIdToken(token, 'client')).rejects.toThrow('request aborted');
    await jest.advanceTimersByTimeAsync(4999);
    expect(signal.aborted).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    await result;
    expect(signal.aborted).toBe(true);
    expect(await verifyGoogleIdToken(token, 'client')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('does not cache failed HTTP responses', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockResolvedValue(new Response(JSON.stringify({ keys: [] })));
    global.fetch = fetchMock;
    const { verifyGoogleIdToken } = await import('./google-verify.util');
    await expect(verifyGoogleIdToken(token, 'client')).rejects.toThrow(
      'Google JWKS fetch failed (503)',
    );
    expect(await verifyGoogleIdToken(token, 'client')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('keeps the deadline active while the response body is stalled', async () => {
    global.fetch = jest.fn().mockImplementation((_url: string, options: RequestInit) => {
      const signal = options.signal as AbortSignal;
      return Promise.resolve({
        ok: true,
        json: () =>
          new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => reject(new Error('body aborted')));
          }),
      });
    });
    const { verifyGoogleIdToken } = await import('./google-verify.util');
    const result = expect(verifyGoogleIdToken(token, 'client')).rejects.toThrow('body aborted');
    await jest.advanceTimersByTimeAsync(5000);
    await result;
    expect(jest.getTimerCount()).toBe(0);
  });
});
