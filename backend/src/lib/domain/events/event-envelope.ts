export type DomainEventType =
  // Stage 0 / Testing
  | 'sample.test_event'
  // Stage 1: Identity & Profiles
  | 'user.created'
  | 'user.deleted'
  | 'user.logged_in'
  | 'session.revoked'
  // Stage 1: Media
  | 'media.uploaded'
  | 'media.processing_failed'
  | 'media.ready'
  // Stage 2: Onboarding & Profile
  | 'onboarding.completed'
  | 'profile.updated'
  | 'experience.added'
  | 'user.topics_set'
  | 'community.joined'
  // Stage 2: Connections
  | 'connection.requested'
  | 'connection.accepted'
  | 'connection.removed'
  | 'user.blocked'
  // Stage 3: Content lifecycle
  | 'post.published'
  | 'post.updated'
  | 'post.deleted'
  | 'blog.published'
  // Vinden V1 — a work is SUBMITTED (author pressed Publish) and now sits in
  // `pending_verification`. Routed to VERIFICATION only: nothing world-facing
  // may react to a work that is not live yet.
  | 'work.submitted'
  // …and `work.published` now means GONE LIVE — emitted by VerificationWorker
  // once the report clears the threshold and the post flips to `published`
  // (activity log distinguishes work vs post; search/match index off this).
  | 'work.published'
  // Stage 3: Engagement. `post.liked` fires ONLY on a genuinely new reaction
  // (payload.isNewReaction); changing a reaction type does not re-increment.
  | 'post.liked'
  | 'post.unliked'
  | 'comment.added' // canonical comment-created event (drives count + notify + activity)
  | 'comment.liked'
  | 'comment.unliked'
  | 'comment.deleted'
  | 'post.reposted'
  | 'post.unreposted'
  | 'post.saved'
  | 'post.unsaved'
  | 'post.shared'
  | 'post.reported'
  | 'mention.created'
  // Stage 3: Search
  | 'search.reindex'
  // Stage 4: Messaging & Real-time
  // `message.sent` payload: { conversationId, conversationType, senderId,
  //   recipientIds: string[], preview: string } — the push worker never
  //   re-queries participants.
  // `conversation.created` payload: { conversationType, communityId?, memberIds }.
  // `conversation.member_added`/`_removed` payload: { conversationId, userId (target), title? }.
  | 'message.sent'
  | 'message.deleted'
  | 'conversation.created'
  | 'conversation.member_added'
  | 'conversation.member_removed'
  // Stage 5: Communities (full module)
  // `community.joined` (Stage 2) stays the canonical member-join event — every
  //   join path (onboarding, self-join, invite-accept, request-approve) emits it.
  // Single-recipient notification events carry payload.targetUserId (worker
  //   convention); `community.join_requested` carries payload.adminIds: string[]
  //   (multi-recipient arm). All community.* events carry payload.communityId +
  //   payload.communityName so workers never re-query for display text.
  | 'community.created'
  | 'community.updated'
  | 'community.deleted'
  | 'community.left' // payload: { communityId, reason? }
  | 'community.member_removed' // admin removed a member; payload.targetUserId
  | 'community.member_banned' // payload.targetUserId
  | 'community.member_unbanned'
  | 'community.role_changed' // payload: { targetUserId, role }
  | 'community.invite_sent' // payload: { targetUserId (invitee), inviteId }
  | 'community.invite_accepted' // payload: { targetUserId (inviter), inviteId }
  | 'community.invite_declined'
  | 'community.join_requested' // payload: { adminIds: string[], requestId }
  | 'community.join_approved' // payload: { targetUserId (requester) }
  | 'community.join_declined'
  // Stage 5: moderation (post.reported exists since Stage 3)
  | 'comment.reported'
  | 'user.reported'
  // Reports the community itself; filed unscoped (community_id null) so it does
  // not surface in the reported community's own moderator panel.
  | 'community.reported'
  // Stage 6: Events
  // All event.* carry payload.eventId (== entity_id), payload.eventTitle, and
  //   payload.communityId (null for standalone) so workers never re-query for
  //   display text or analytics scoping.
  // event.rsvp carries payload.targetUserId (creator — single-recipient arm).
  // event.updated carries payload.changedFields: string[] (major-change notify).
  // event.created / event.updated / event.cancelled / event.reminder fan out to
  //   UNBOUNDED recipient sets (community members / attendees) — the worker
  //   queries recipients at consume time in batches; ids never ride the payload.
  | 'event.created'
  | 'event.updated' // major change only (start/end/venue/meeting_url)
  | 'event.cancelled'
  | 'event.rsvp'
  | 'event.withdrawn'
  | 'event.reminder' // emitted by the SCHEDULER worker at start_at − 24h
  | 'event.reported'
  // Stage 7: Jobs & ATS
  // application.submitted payload: { applicationId, jobId (== entity_id),
  //   roleTitle, companyId, companyName, applicantId,
  //   targetUserId (hiring contact — single-recipient notification arm) }.
  //   entity_type='job' so hourly aggregation collapses "N people applied".
  // job.published payload: { jobId, companyId, roleTitle } — routed [] until
  //   Stage 8 wires notifications/search/company-analytics to it.
  | 'application.submitted'
  | 'job.published'
  | 'job.saved' // routed [] — private bookmark (no counter, no notify)
  | 'job.reported' // routed [] — moderation reads the reports table
  // Stage 7: résumé pipeline (WS8). resume.uploaded payload: { userId (== entity_id),
  //   resumeMediaId } — the RESUME_PARSE worker presigns + calls the sidecar.
  // resume.parsed payload: { userId, keywordCount }; resume.parse_failed
  //   payload: { userId, reason }. Both routed [] (client polls GET /jobs/resume).
  | 'resume.uploaded'
  | 'resume.parsed'
  | 'resume.parse_failed'
  // Stage 8: Company & Recruiter Panel
  // company.created payload: { companyId (== entity_id), name, createdBy }
  // company.updated payload: { companyId, changedFields: string[] }
  // company.deleted payload: { companyId }
  // company.followed payload: { companyId, followerId } — activity log only (no notify, §0)
  // company.reported payload: { companyId, reporterId } — routed [] (reports table)
  | 'company.created'
  | 'company.updated'
  | 'company.deleted'
  | 'company.followed'
  | 'company.reported'
  // job.updated payload: { jobId (== entity_id), companyId, roleTitle,
  //   changedFields: string[] } — applicants notified only when non-empty (event.updated rule)
  // job.status_changed payload: { jobId, companyId, roleTitle, from, to } —
  //   indexer keeps the FTS doc active-only; closed does NOT notify (§0)
  // job.deleted payload: { jobId, companyId, roleTitle } — applicants notified
  //   ("a job you applied to was closed"); indexer drops the doc
  | 'job.updated'
  | 'job.status_changed'
  | 'job.deleted'
  // application.status_changed payload: { applicationId, jobId (== entity_id for
  //   aggregation), roleTitle, companyId, from, to, targetUserId: applicantId }
  | 'application.status_changed'
  // interview.scheduled / interview.cancelled payload: { interviewId,
  //   applicationId, jobId, roleTitle, companyId, scheduledAt,
  //   targetUserId: applicantId }
  | 'interview.scheduled'
  | 'interview.cancelled'
  // Stage 9: Work Section (Social & Engagement Layer). Entity is always
  //   post/postId. actor = voucher/sharer/owner; work.recruiter_viewed is
  //   scheduler-emitted (actor_id = null, the lifecycle-job convention).
  // work.vouched payload: { targetUserId (work author — single-recipient notify
  //   arm), skill } — entity_type='post' so hourly aggregation collapses
  //   "X and N others vouched".
  // work.vouch_withdrawn payload: { skill } — POST_COUNTERS only.
  // work.shared_to_community payload: { communityId } — ACTIVITY_LOG only.
  // work.intent_set payload: { intentTypes: string[] } — routed [] (no V1
  //   consumer; the job.published→[] precedent).
  // work.recruiter_viewed payload: { targetUserId (author), count, statDate } —
  //   emitted by the nightly rollup only when recruiter_views > 0; event_id is
  //   deterministic per (post, statDate) so fan-out dedupe absorbs re-runs.
  | 'work.vouched'
  | 'work.vouch_withdrawn'
  | 'work.shared_to_community'
  | 'work.intent_set'
  | 'work.recruiter_viewed'
  // Stage 10: account data export (settings → EXPORTS queue → notification).
  // account.export_requested payload: { userId (== entity_id) } — consumed by
  //   ExportWorker, which gathers the user's data, uploads a private JSON to
  //   S3 and emits export_ready.
  // account.export_ready payload: { targetUserId, url (presigned GET, 24h),
  //   expiresAt } — emitted with actor_id = null (system convention) so the
  //   fan-out worker's skip-own-action rule doesn't drop the notification.
  | 'account.export_requested'
  | 'account.export_ready'
  // Vinden V1: proof-of-work verification (manual trigger, §0-14).
  // work.verification.requested payload: { postId (== entity_id), authorId } —
  //   consumed by VerificationWorker (VERIFICATION queue).
  // work.verification.completed payload: { targetUserId (owner), postId,
  //   confidence, workScore, verified } — emitted actor-less (system
  //   convention) so the fan-out skip-own-action rule doesn't drop it.
  // work.verification.failed payload: { postId, targetUserId (owner), reason }
  //   — actor-less. The work stays `pending_verification` (invisible to the
  //   world), so the owner MUST be told to fix it: routed to NOTIFICATIONS.
  | 'work.verification.requested'
  | 'work.verification.completed'
  | 'work.verification.failed'
  // Legacy stub (kept: referenced by existing notification worker + tests)
  | 'post.created';

export interface DomainEvent<T = unknown> {
  event_id: string;
  type: DomainEventType;
  occurred_at: string;
  actor_id: string | null;
  entity_type: string;
  entity_id: string;
  payload: T;
}
