import { sendMessageSchema } from './message.schema';

describe('sendMessageSchema', () => {
  const uuid = '01900000-0000-7000-8000-000000000001';

  it('accepts a valid text message', () => {
    const r = sendMessageSchema.safeParse({ contentType: 'text', contentBody: 'hello' });
    expect(r.success).toBe(true);
  });

  it('rejects empty / whitespace-only text', () => {
    expect(sendMessageSchema.safeParse({ contentType: 'text', contentBody: '' }).success).toBe(
      false,
    );
    expect(sendMessageSchema.safeParse({ contentType: 'text', contentBody: '   ' }).success).toBe(
      false,
    );
  });

  it('rejects text over 5000 chars', () => {
    const r = sendMessageSchema.safeParse({ contentType: 'text', contentBody: 'a'.repeat(5001) });
    expect(r.success).toBe(false);
  });

  it('requires attachmentMediaId for image', () => {
    expect(sendMessageSchema.safeParse({ contentType: 'image' }).success).toBe(false);
    expect(
      sendMessageSchema.safeParse({ contentType: 'image', attachmentMediaId: uuid }).success,
    ).toBe(true);
  });

  it('validates the location coordinate pair and bounds', () => {
    expect(
      sendMessageSchema.safeParse({ contentType: 'location', location: { lat: 12, lng: 77 } })
        .success,
    ).toBe(true);
    expect(
      sendMessageSchema.safeParse({ contentType: 'location', location: { lat: 91, lng: 0 } })
        .success,
    ).toBe(false);
    expect(sendMessageSchema.safeParse({ contentType: 'location' }).success).toBe(false);
  });

  it('rejects an unknown content type', () => {
    expect(sendMessageSchema.safeParse({ contentType: 'sticker' }).success).toBe(false);
  });

  it('caps the client nonce at 64 chars', () => {
    const r = sendMessageSchema.safeParse({
      contentType: 'text',
      contentBody: 'hi',
      clientGeneratedNonce: 'x'.repeat(65),
    });
    expect(r.success).toBe(false);
  });
});
