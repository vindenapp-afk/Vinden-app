import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

const nonce = z.string().min(1).max(64).optional();
const caption = z.string().trim().max(5000).optional();
const replyTo = z.string().uuid().optional();

/**
 * Send-message body/frame — discriminated on `contentType` (WS5.1). One Zod
 * schema shared by the REST body and the WS NEW_MESSAGE_SUBMIT frame so both
 * transports validate identically.
 */
export const sendMessageSchema = z.discriminatedUnion('contentType', [
  z.object({
    contentType: z.literal('text'),
    contentBody: z.string().trim().min(1).max(5000), // empty/whitespace-only blocked
    replyToMessageId: replyTo,
    clientGeneratedNonce: nonce,
  }),
  z.object({
    contentType: z.literal('image'),
    attachmentMediaId: z.string().uuid(),
    contentBody: caption,
    replyToMessageId: replyTo,
    clientGeneratedNonce: nonce,
  }),
  z.object({
    contentType: z.literal('audio'),
    attachmentMediaId: z.string().uuid(),
    contentBody: caption,
    replyToMessageId: replyTo,
    clientGeneratedNonce: nonce,
  }),
  z.object({
    contentType: z.literal('document'),
    attachmentMediaId: z.string().uuid(),
    contentBody: caption,
    replyToMessageId: replyTo,
    clientGeneratedNonce: nonce,
  }),
  z.object({
    contentType: z.literal('location'),
    location: z.object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
    }),
    contentBody: caption,
    replyToMessageId: replyTo,
    clientGeneratedNonce: nonce,
  }),
]);
// Discriminated union → validated via a per-param ZodValidationPipe in the
// controller (see CreateConversation note above).
export type SendMessageInput = z.infer<typeof sendMessageSchema>;

export const listMessagesSchema = z.object({
  before: z.string().uuid().optional(), // keyset: return messages with id < before
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
export class ListMessagesDto extends createZodDto(listMessagesSchema) {}

export const markReadSchema = z.object({
  lastReadMessageId: z.string().uuid(),
});
export class MarkReadDto extends createZodDto(markReadSchema) {}

export const syncSchema = z.object({
  since_id: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(500).default(500),
});
export class SyncDto extends createZodDto(syncSchema) {}

export const deleteMessageSchema = z.object({
  scope: z.enum(['self', 'everyone']).default('self'),
});
export class DeleteMessageDto extends createZodDto(deleteMessageSchema) {}

export const forwardMessageSchema = z.object({
  targetConversationIds: z.array(z.string().uuid()).min(1).max(5),
});
export class ForwardMessageDto extends createZodDto(forwardMessageSchema) {}

export const searchMessagesSchema = z.object({
  q: z.string().trim().min(1).max(200),
});
export class SearchMessagesDto extends createZodDto(searchMessagesSchema) {}

export const registerDeviceSchema = z.object({
  platform: z.enum(['ios', 'android']),
  pushToken: z.string().min(1).max(512),
});
export class RegisterDeviceDto extends createZodDto(registerDeviceSchema) {}
