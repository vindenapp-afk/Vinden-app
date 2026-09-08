import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

export const presignRequestSchema = z.object({
  kind: z.enum([
    'avatar',
    'cover_image',
    'post_media',
    'event_poster',
    'company_banner',
    'company_logo',
    'chat_image',
    'chat_audio',
    'chat_document',
    'resume',
    'community_icon',
    'community_cover',
  ]),
  contentType: z.string(),
  byteSize: z.number().int().positive(),
});

export class PresignRequestDto extends createZodDto(presignRequestSchema) {}

export const presignResponseSchema = z.object({
  mediaId: z.string().uuid(),
  uploadUrl: z.string().url(),
  cdnUrl: z.string().url(),
});

export class PresignResponseDto extends createZodDto(presignResponseSchema) {}
