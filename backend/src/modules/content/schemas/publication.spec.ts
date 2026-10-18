import { createPostSchema } from './post.schema';

describe('Publication validation', () => {
  const publication = {
    kind: 'podcast',
    title: 'Building together',
    url: 'https://podcasts.vindenapp.com/episode',
  };
  it('accepts a podcast with an optional cover and no description', () => {
    expect(createPostSchema.parse({ postType: 'podcast', publication }).publication?.title).toBe(
      'Building together',
    );
  });
  it.each([
    'javascript:alert(1)',
    'http://podcasts.vindenapp.com',
    'https://name:password@vindenapp.com',
  ])('rejects unsafe publication link %s', (url) => {
    expect(
      createPostSchema.safeParse({ postType: 'podcast', publication: { ...publication, url } })
        .success,
    ).toBe(false);
  });
  it('rejects missing metadata, mismatched kinds and publication data on ordinary posts', () => {
    expect(
      createPostSchema.safeParse({ postType: 'product', contentText: 'A product' }).success,
    ).toBe(false);
    expect(createPostSchema.safeParse({ postType: 'product', publication }).success).toBe(false);
    expect(
      createPostSchema.safeParse({ postType: 'text', contentText: 'Text', publication }).success,
    ).toBe(false);
  });
});
