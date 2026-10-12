import { LinkPreviewWorker } from './link-preview.worker';
import * as ssrf from '../lib/link-preview/ssrf';

jest.mock('../lib/link-preview/ssrf', () => ({
  // Default: every URL passes the SSRF guard (returns a URL object). Individual
  // tests override to simulate a blocked hop.
  assertPublicHttpUrl: jest.fn(async (u: string) => new URL(u)),
  // The real guardedFetch pins DNS at connect time; here it delegates to the
  // per-test `global.fetch` stub so the worker's control flow stays testable.
  guardedFetch: (u: string | URL, init?: RequestInit) => global.fetch(u as string, init),
}));

const mockedAssert = ssrf.assertPublicHttpUrl as jest.Mock;

/** Build a fetch Response-like whose body streams the given HTML once. */
function htmlResponse(
  html: string,
  init: { status?: number; contentType?: string; location?: string } = {},
) {
  const bytes = new TextEncoder().encode(html);
  let sent = false;
  return {
    status: init.status ?? 200,
    ok: (init.status ?? 200) < 400,
    headers: {
      get: (k: string) => {
        const key = k.toLowerCase();
        if (key === 'content-type') return init.contentType ?? 'text/html; charset=utf-8';
        if (key === 'location') return init.location ?? null;
        return null;
      },
    },
    body: {
      getReader: () => ({
        read: async () =>
          sent ? { done: true, value: undefined } : ((sent = true), { done: false, value: bytes }),
        cancel: async () => undefined,
      }),
    },
  };
}

function makeWorker() {
  const prisma: any = {
    message: { findUnique: jest.fn(), update: jest.fn() },
    conversationParticipant: {
      findMany: jest.fn().mockResolvedValue([{ userId: 'u1' }, { userId: 'u2' }]),
    },
  };
  const emitter = { emitToUsers: jest.fn() };
  const worker = new LinkPreviewWorker(prisma as any, emitter as any);
  return { worker, prisma, emitter };
}

beforeEach(() => {
  mockedAssert.mockImplementation(async (u: string) => new URL(u));
  jest.restoreAllMocks();
});

describe('LinkPreviewWorker.parseOg', () => {
  const parse = (w: LinkPreviewWorker, html: string, url = 'https://example.com') =>
    (w as any).parseOg(html, url);

  it('extracts Open Graph tags', () => {
    const { worker } = makeWorker();
    const html = `<html><head>
      <meta property="og:title" content="Hello World"/>
      <meta property="og:description" content="A nice page"/>
      <meta property="og:image" content="https://cdn.example.com/x.png"/>
      <meta property="og:site_name" content="Example"/>
    </head></html>`;
    const og = parse(worker, html);
    expect(og.title).toBe('Hello World');
    expect(og.description).toBe('A nice page');
    expect(og.imageUrl).toBe('https://cdn.example.com/x.png');
    expect(og.siteName).toBe('Example');
    expect(og.url).toBe('https://example.com');
  });

  it('falls back to <title> and meta description when no OG tags', () => {
    const { worker } = makeWorker();
    const html = `<html><head>
      <title>Plain Title</title>
      <meta name="description" content="Plain description"/>
    </head></html>`;
    const og = parse(worker, html);
    expect(og.title).toBe('Plain Title');
    expect(og.description).toBe('Plain description');
    expect(og.imageUrl).toBeUndefined();
  });

  it('handles reversed attribute order (content before property)', () => {
    const { worker } = makeWorker();
    const html = `<meta content="Reversed" property="og:title">`;
    expect(parse(worker, html).title).toBe('Reversed');
  });
});

describe('LinkPreviewWorker.process', () => {
  it('persists the preview and emits MESSAGE_UPDATED on a good fetch', async () => {
    const { worker, prisma, emitter } = makeWorker();
    global.fetch = jest
      .fn()
      .mockResolvedValue(htmlResponse('<meta property="og:title" content="Great"/>')) as any;
    prisma.message.findUnique.mockResolvedValue({ conversationId: 'c1', deletedScope: null });

    await worker.process({ data: { messageId: 'm1', url: 'https://example.com' } } as any);

    expect(prisma.message.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'm1' },
        data: expect.objectContaining({ linkPreview: expect.objectContaining({ title: 'Great' }) }),
      }),
    );
    expect(emitter.emitToUsers).toHaveBeenCalledWith(
      ['u1', 'u2'],
      'MESSAGE_UPDATED',
      expect.objectContaining({ messageId: 'm1' }),
    );
  });

  it('re-validates every redirect hop and aborts on a blocked hop (SSRF)', async () => {
    const { worker, prisma } = makeWorker();
    // First hop 302 → internal address; second hop is rejected by the guard.
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(
        htmlResponse('', { status: 302, location: 'http://169.254.169.254/' }),
      );
    mockedAssert
      .mockImplementationOnce(async (u: string) => new URL(u)) // start URL ok
      .mockImplementationOnce(async () => {
        throw new Error('blocked_ip');
      }); // redirect target blocked

    await worker.process({ data: { messageId: 'm1', url: 'https://evil.example' } } as any);

    expect(prisma.message.update).not.toHaveBeenCalled();
  });

  it('ignores a non-HTML content type', async () => {
    const { worker, prisma } = makeWorker();
    global.fetch = jest
      .fn()
      .mockResolvedValue(htmlResponse('{"x":1}', { contentType: 'application/json' })) as any;

    await worker.process({ data: { messageId: 'm1', url: 'https://api.example' } } as any);

    expect(prisma.message.update).not.toHaveBeenCalled();
  });

  it('does not enrich a message deleted-for-everyone', async () => {
    const { worker, prisma, emitter } = makeWorker();
    global.fetch = jest
      .fn()
      .mockResolvedValue(htmlResponse('<meta property="og:title" content="X"/>')) as any;
    prisma.message.findUnique.mockResolvedValue({ conversationId: 'c1', deletedScope: 'everyone' });

    await worker.process({ data: { messageId: 'm1', url: 'https://example.com' } } as any);

    expect(prisma.message.update).not.toHaveBeenCalled();
    expect(emitter.emitToUsers).not.toHaveBeenCalled();
  });

  it('is terminal-silent when the fetch throws', async () => {
    const { worker, prisma } = makeWorker();
    global.fetch = jest.fn().mockRejectedValue(new Error('network')) as any;

    await expect(
      worker.process({ data: { messageId: 'm1', url: 'https://example.com' } } as any),
    ).resolves.toBeUndefined();
    expect(prisma.message.update).not.toHaveBeenCalled();
  });
});
