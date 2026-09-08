import {
  isDribbbleProfileUrl,
  isDribbbleShotUrl,
  isMediumUrl,
  selectVerificationSource,
} from './source';
import { PrismaService } from '../db/prisma.service';

describe('isMediumUrl', () => {
  it.each([
    'https://medium.com/@harshjha/backpressure-in-rust-174f39336153',
    'https://www.medium.com/@harshjha/backpressure-174f39336153?source=rss',
    'https://harshjha.medium.com/backpressure-174f39336153',
    'https://medium.com/better-programming/backpressure-174f39336153',
  ])('accepts the article shape %s', (url) => {
    expect(isMediumUrl(url)).toBe(true);
  });

  it.each([
    'https://medium.com/@harshjha', // a profile, not an article
    'https://medium.com/tag/rust', // reserved segment
    'https://medium.com/feed/@harshjha',
    'https://blog.example.com/my-post', // custom domain → live-website source
    'https://notmedium.com/@x/y',
    '',
    null,
    undefined,
  ])('rejects %s', (url) => {
    expect(isMediumUrl(url as string)).toBe(false);
  });
});

describe('isDribbbleShotUrl', () => {
  it.each([
    'https://dribbble.com/shots/27582993-Qonsul-Business-consulting-Website',
    'https://www.dribbble.com/shots/27582993-Qonsul',
    'https://dribbble.com/shots/27582993',
    'https://dribbble.com/shots/27582993?utm_source=x',
  ])('accepts the shot shape %s', (url) => {
    expect(isDribbbleShotUrl(url)).toBe(true);
  });

  it.each([
    'https://dribbble.com/nizamuddin', // a profile, not a shot
    'https://dribbble.com/shots/not-a-number',
    'https://dribbble.com/shots/27582993/comments', // robots-disallowed sub-path
    'https://behance.net/gallery/123/x',
    '',
    null,
  ])('rejects %s', (url) => {
    expect(isDribbbleShotUrl(url as string)).toBe(false);
  });
});

describe('isDribbbleProfileUrl', () => {
  it.each([
    'https://dribbble.com/nizamuddin',
    'https://dribbble.com/nizamuddin/about',
    'https://www.dribbble.com/nizam-uddin/',
  ])('accepts the profile shape %s', (url) => {
    expect(isDribbbleProfileUrl(url)).toBe(true);
  });

  it.each([
    'https://dribbble.com/shots/27582993', // reserved first segment
    'https://dribbble.com/designers',
    'https://dribbble.com/nizamuddin/followers', // robots-disallowed
    'https://example.com/nizamuddin',
    '',
    null,
  ])('rejects %s', (url) => {
    expect(isDribbbleProfileUrl(url as string)).toBe(false);
  });
});

describe('selectVerificationSource priority (§0-10)', () => {
  // No file blocks anywhere in these cases — link sources win before we look.
  const prisma = {
    portfolioBlock: { findMany: jest.fn().mockResolvedValue([]) },
    mediaAsset: { findMany: jest.fn().mockResolvedValue([]) },
  } as unknown as PrismaService;

  const medium = 'https://medium.com/@harshjha/backpressure-174f39336153';
  const docs = 'https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrSt/edit';
  const github = 'https://github.com/harshjha/ingest';
  const shot = 'https://dribbble.com/shots/27582993-Qonsul';
  const dribbbleProfile = 'https://dribbble.com/nizamuddin';

  it('github outranks medium — the commit-email arm is the strongest signal', async () => {
    const src = await selectVerificationSource(prisma, 'p1', {
      githubUrl: github,
      mediumUrl: medium,
      docsUrl: docs,
    });
    expect(src).toEqual({ type: 'github', ref: github });
  });

  it('medium outranks google docs — a post carries public authorship evidence', async () => {
    const src = await selectVerificationSource(prisma, 'p1', {
      githubUrl: null,
      mediumUrl: medium,
      docsUrl: docs,
    });
    expect(src).toEqual({ type: 'medium', ref: medium });
  });

  it('a non-article medium link is ignored and docs takes over', async () => {
    const src = await selectVerificationSource(prisma, 'p1', {
      githubUrl: null,
      mediumUrl: 'https://medium.com/@harshjha',
      docsUrl: docs,
    });
    expect(src).toEqual({ type: 'gdoc', ref: docs });
  });

  it('a medium link alone is a valid source', async () => {
    const src = await selectVerificationSource(prisma, 'p1', {
      githubUrl: null,
      mediumUrl: medium,
      docsUrl: null,
    });
    expect(src).toEqual({ type: 'medium', ref: medium });
  });

  it('nothing linked and no file blocks → no verifiable source', async () => {
    const src = await selectVerificationSource(prisma, 'p1', {
      githubUrl: null,
      mediumUrl: null,
      docsUrl: null,
    });
    expect(src).toBeNull();
  });

  it('medium outranks dribbble — an article is far more scoreable than a title', async () => {
    const src = await selectVerificationSource(prisma, 'p1', {
      githubUrl: null,
      mediumUrl: medium,
      dribbbleUrl: shot,
      dribbbleProfileUrl: dribbbleProfile,
      docsUrl: null,
    });
    expect(src).toEqual({ type: 'medium', ref: medium });
  });

  it('dribbble outranks google docs, and `ref` is the shot', async () => {
    const src = await selectVerificationSource(prisma, 'p1', {
      githubUrl: null,
      mediumUrl: null,
      dribbbleUrl: shot,
      dribbbleProfileUrl: dribbbleProfile,
      docsUrl: docs,
    });
    expect(src).toEqual({ type: 'dribbble', ref: shot });
  });

  // Dribbble blocks shot pages, so the profile is the only thing that can be
  // read AND the only thing that ties the shot to a person. Half the pair is
  // not a source at all.
  it('a shot without a profile link is not a source and falls through', async () => {
    const src = await selectVerificationSource(prisma, 'p1', {
      githubUrl: null,
      mediumUrl: null,
      dribbbleUrl: shot,
      dribbbleProfileUrl: null,
      docsUrl: docs,
    });
    expect(src).toEqual({ type: 'gdoc', ref: docs });
  });

  it('a profile without a shot link is not a source either', async () => {
    const src = await selectVerificationSource(prisma, 'p1', {
      githubUrl: null,
      mediumUrl: null,
      dribbbleUrl: null,
      dribbbleProfileUrl: dribbbleProfile,
      docsUrl: null,
    });
    expect(src).toBeNull();
  });

  it('a malformed profile link disqualifies the pair', async () => {
    const src = await selectVerificationSource(prisma, 'p1', {
      githubUrl: null,
      mediumUrl: null,
      dribbbleUrl: shot,
      dribbbleProfileUrl: 'https://dribbble.com/designers',
      docsUrl: null,
    });
    expect(src).toBeNull();
  });
});
