/** The API validates the URL; recheck before exposing user content as a link. */
export default function PublicationLink({ publication }) {
  if (!publication) return null
  try { const url = new URL(publication.url); if (url.protocol !== 'https:' || url.username || url.password) return null } catch { return null }
  return <a className="publication-link" href={publication.url} target="_blank" rel="noopener noreferrer" onClick={(event) => event.stopPropagation()}>{publication.kind === 'podcast' ? 'Listen to episode' : 'Visit product'} ↗</a>
}
