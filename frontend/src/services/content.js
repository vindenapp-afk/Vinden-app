/**
 * Post authoring — `POST /posts` (text + media). See backend
 * src/modules/content/content.controller.ts. Blog + portfolio editors
 * (`/blogs`, `/portfolios`) are a later pass.
 */

/** `body`: { postType:'text'|'media', contentText?, visibility?, communityId?, location?, tags?, mediaIds? } */
export const createPost = (client, body) => client.post('/posts', body)
