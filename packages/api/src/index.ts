// Domain modules (feed, jobs, communities, …) are consumed via their own
// subpath (`@hatch/api/feed`, `@hatch/api/feed.hooks`, …) rather than
// re-exported here — several domains share identifier names (e.g.
// `logoColorFor`, `avatarColorFor`, `COMPANY_SIZES`), which a single barrel
// can't re-export without collisions.
export * from './ApiError'
export * from './client'
export * from './ApiProvider'
