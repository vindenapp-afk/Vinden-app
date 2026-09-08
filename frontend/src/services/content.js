/**
 * Content authoring — posts, blogs (Markdown), and portfolios (block editor).
 * Backend: src/modules/content (content.controller + editor.controller).
 *
 *   POST  /posts                       text + media posts
 *   POST  /blogs                       { title, contentMd, … }        → the created blog
 *   PATCH /blogs/:id
 *   GET   /blogs/:id
 *   POST  /portfolios                  { title, workType, blocks[], … } → the created work
 *   PATCH /portfolios/:id
 *   GET   /portfolios/:id
 *
 * `client` is the object from `useApi()`.
 */

/** `body`: { postType:'text'|'media', contentText?, visibility?, communityId?, location?, tags?, mediaIds? } */
export const createPost = (client, body) => client.post('/posts', body)

// ---- blogs ---------------------------------------------------------------

export const createBlog = (client, body) => client.post('/blogs', body)
export const updateBlog = (client, id, body) => client.patch(`/blogs/${id}`, body)
export const getBlog = (client, id) => client.get(`/blogs/${id}`)

// ---- portfolios (work) -------------------------------------------------

export const WORK_TYPES = [
  { key: 'case_study', label: 'Case study' },
  { key: 'research', label: 'Research' },
  { key: 'code', label: 'Code' },
  { key: 'marketing', label: 'Marketing' },
  { key: 'other', label: 'Other' },
]

export const WORK_INTENT_TYPES = [
  { key: 'showcasing', label: 'Showcasing' },
  { key: 'collaborators', label: 'Looking for collaborators' },
  { key: 'opportunities', label: 'Open to opportunities' },
  { key: 'feedback', label: 'Seeking feedback' },
  { key: 'beta_testers', label: 'Want beta testers' },
  { key: 'investors', label: 'Seeking investors' },
  { key: 'hiring', label: 'Hiring' },
]

export const VISIBILITY_OPTIONS = [
  { key: 'everyone', label: 'Everyone' },
  { key: 'connections', label: 'Connections only' },
  { key: 'only_me', label: 'Only me' },
]

export const PORTFOLIO_LINK_FIELDS = [
  { key: 'githubUrl', label: 'GitHub', placeholder: 'https://github.com/you/project' },
  { key: 'figmaUrl', label: 'Figma', placeholder: 'https://figma.com/file/…' },
  { key: 'youtubeUrl', label: 'YouTube', placeholder: 'https://youtube.com/watch?v=…' },
  { key: 'docsUrl', label: 'Google Doc / Slides', placeholder: 'https://docs.google.com/document/d/…' },
  { key: 'mediumUrl', label: 'Medium article', placeholder: 'https://medium.com/@you/post' },
]

export const createPortfolio = (client, body) => client.post('/portfolios', body)
export const updatePortfolio = (client, id, body) => client.patch(`/portfolios/${id}`, body)
export const getPortfolio = (client, id) => client.get(`/portfolios/${id}`)

/**
 * Turn a plain-text editor body into the ordered `blocks` array the portfolio
 * editor expects: blank-line-separated chunks become `paragraph` blocks; a
 * chunk that is a single `# `-prefixed line becomes a `heading`. An optional
 * trailing image block references an uploaded media id.
 */
export function textToPortfolioBlocks(body, imageMediaId) {
  const blocks = String(body || '')
    .split(/\n\s*\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((chunk, i) => {
      const heading = chunk.match(/^#{1,3}\s+(.+)$/)
      return heading
        ? { ordinal: i, blockType: 'heading', contentText: heading[1] }
        : { ordinal: i, blockType: 'paragraph', contentText: chunk }
    })
  if (imageMediaId) {
    blocks.push({ ordinal: blocks.length, blockType: 'image', mediaId: imageMediaId })
  }
  return blocks
}
