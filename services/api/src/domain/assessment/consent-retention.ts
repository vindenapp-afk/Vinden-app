import { Prisma } from '@prisma/client';
import { DomainException } from '../../common/exceptions/domain.exception';

/**
 * Interview disclosure (blueprint 10.1): the candidate must accept the current
 * version before an interview starts; the version and time are stored on the
 * session. Bump the version whenever the disclosure text changes (the web and
 * mobile copy live in @hatch/api/interview).
 */
export const INTERVIEW_CONSENT_VERSION = 'interview-2026-12-09';

export function assertInterviewConsent(version: string | null | undefined): string {
  if (version !== INTERVIEW_CONSENT_VERSION) {
    throw new DomainException(
      'consent_required',
      'Please read and accept the interview disclosure to start.',
      422,
      { expected: INTERVIEW_CONSENT_VERSION },
    );
  }
  return version;
}

const DAY_MS = 86_400_000;
/** An in-progress interview untouched this long is treated as abandoned. */
export const INTERVIEW_ABANDON_AFTER_DAYS = 7;

/**
 * Retention (blueprint 10): interview answers, transcripts and sandbox output
 * are cleared after `transcriptDays`; whole assessment reports are deleted
 * after `reportDays`. Scores, statuses and the cost ledger stay (no free text).
 * Defaults are set in config and need the owner's (and legal) confirmation.
 */
export async function sweepAssessmentRetention(
  db: { $executeRaw: (q: TemplateStringsArray | Prisma.Sql, ...v: unknown[]) => Promise<number> },
  transcriptDays: number,
  reportDays: number,
  now = new Date(),
) {
  const transcriptCutoff = new Date(now.getTime() - transcriptDays * DAY_MS);
  const reportCutoff = new Date(now.getTime() - reportDays * DAY_MS);
  const answers = await db.$executeRaw`
    UPDATE ai_interview_turns t
       SET answer = NULL, evaluation = t.evaluation - 'transcript'
      FROM ai_interview_sessions s
     WHERE t.session_id = s.id
       AND s.completed_at IS NOT NULL
       AND s.completed_at < ${transcriptCutoff}
       AND t.answer IS NOT NULL`;
  const logs = await db.$executeRaw`
    UPDATE sandbox_runs SET log_excerpt = NULL
     WHERE created_at < ${transcriptCutoff} AND log_excerpt IS NOT NULL`;
  const reports = await db.$executeRaw`
    DELETE FROM assessment_reports WHERE created_at < ${reportCutoff}`;
  return { answers, logs, reports };
}

/**
 * An interview left idle ends as `abandoned` with an end time, so the
 * transcript retention above reaches it too. Reservations still open on it (a
 * crash between reserve and settle) are released at the same time.
 */
export async function sweepAbandonedInterviews(
  db: { $executeRaw: (q: TemplateStringsArray | Prisma.Sql, ...v: unknown[]) => Promise<number> },
  now = new Date(),
) {
  const idleCutoff = new Date(now.getTime() - INTERVIEW_ABANDON_AFTER_DAYS * DAY_MS);
  const reservations = await db.$executeRaw`
    UPDATE ai_provider_calls c
       SET status = 'failed', actual_paise = 0, settled_at = ${now}
      FROM ai_interview_sessions s
     WHERE c.session_id = s.id
       AND c.status = 'reserved'
       AND s.status = 'in_progress'
       AND s.last_activity_at < ${idleCutoff}`;
  const abandoned = await db.$executeRaw`
    UPDATE ai_interview_sessions
       SET status = 'abandoned', end_reason = 'idle', reserved_paise = 0, completed_at = ${now}
     WHERE status = 'in_progress'
       AND last_activity_at < ${idleCutoff}`;
  return { abandoned, reservations };
}
