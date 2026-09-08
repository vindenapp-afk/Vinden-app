import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

/**
 * Stage 3 / WS8 — unified search. `posts`/`blogs` hit the FTS projection
 * (search_documents.tsv), `people` uses pg_trgm on username/name, `communities`
 * trigram on name. Results are visibility-filtered for the caller in the service.
 */

export const searchQuerySchema = z.object({
  q: z.string().trim().min(1).max(200),
  type: z
    .enum(['all', 'posts', 'people', 'communities', 'blogs', 'events', 'company', 'job'])
    .default('all'),
  cursor: z.string().optional(),
});
export class SearchQueryDto extends createZodDto(searchQuerySchema) {}

// Recent searches: GET returns last 10, DELETE clears all. No body needed.
