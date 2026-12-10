import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { VERIFIED_THRESHOLD } from '../verification/constants';

/**
 * Company delivery (blueprint 2.1): the candidate's evidence package, frozen
 * when they apply. Only verified works go in, with their public report and the
 * one-time GitHub submission they were verified at. Never included: raw
 * sidecar output (stepOutputs), failure reasons, emails, tokens.
 */
/** v2: each work also carries its assessment report (company view) if one exists. */
export const EVIDENCE_SCHEMA_VERSION = 2;
/** Upper bound on works in one package (the per-user work cap is 20). */
const MAX_WORKS = 20;

type Db = Prisma.TransactionClient;

export interface EvidenceWorkRow {
  postId: string;
  title: string;
  shortDescription: string | null;
  workType: string;
  githubUrl: string | null;
  skills: string[];
  verification: {
    sourceType: string | null;
    confidence: number | null;
    workScore: number | null;
    scoreComponents: unknown;
    strongSignals: unknown;
    weakSignals: unknown;
    concerns: unknown;
    detectedSkills: string[];
    skillScores: unknown;
    reportVersion: string;
    completedAt: Date | null;
  };
  submission: {
    repoFullName: string;
    repoUrl: string;
    branch: string;
    commitSha: string;
    lockedAt: Date;
  } | null;
  /** Company view of the assessment report, as stored. */
  assessment?: unknown | null;
}

export interface EvidencePayload {
  schemaVersion: number;
  capturedAt: string;
  works: Array<{
    postId: string;
    title: string;
    summary: string | null;
    workType: string;
    skills: string[];
    links: { github: string | null };
    submission: {
      repo: string;
      repoUrl: string;
      branch: string;
      commitSha: string;
      lockedAt: string;
    } | null;
    verification: {
      sourceType: string | null;
      confidence: number | null;
      workScore: number | null;
      scoreComponents: unknown;
      strongSignals: unknown;
      weakSignals: unknown;
      concerns: unknown;
      detectedSkills: string[];
      skillScores: unknown;
      reportVersion: string;
      completedAt: string | null;
    };
    assessment: unknown | null;
  }>;
}

/** Pure: rows → payload. Only works whose report clears the threshold. */
export function toEvidencePayload(rows: EvidenceWorkRow[], capturedAt: Date): EvidencePayload {
  const works = rows
    .filter((r) => (r.verification.confidence ?? 0) >= VERIFIED_THRESHOLD)
    .slice(0, MAX_WORKS)
    .map((r) => ({
      postId: r.postId,
      title: r.title,
      summary: r.shortDescription,
      workType: r.workType,
      skills: [...r.skills].sort(),
      links: { github: r.githubUrl },
      submission: r.submission
        ? {
            repo: r.submission.repoFullName,
            repoUrl: r.submission.repoUrl,
            branch: r.submission.branch,
            commitSha: r.submission.commitSha,
            lockedAt: r.submission.lockedAt.toISOString(),
          }
        : null,
      verification: {
        sourceType: r.verification.sourceType,
        confidence: r.verification.confidence,
        workScore: r.verification.workScore,
        scoreComponents: r.verification.scoreComponents ?? null,
        strongSignals: r.verification.strongSignals ?? [],
        weakSignals: r.verification.weakSignals ?? [],
        concerns: r.verification.concerns ?? [],
        detectedSkills: r.verification.detectedSkills,
        skillScores: r.verification.skillScores ?? [],
        reportVersion: r.verification.reportVersion,
        completedAt: r.verification.completedAt?.toISOString() ?? null,
      },
      assessment: r.assessment ?? null,
    }));
  return { schemaVersion: EVIDENCE_SCHEMA_VERSION, capturedAt: capturedAt.toISOString(), works };
}

/** Canonical JSON (sorted keys) so the hash does not depend on key order. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value as Record<string, unknown>)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonicalJson((value as Record<string, unknown>)[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

export function payloadSha256(payload: EvidencePayload): string {
  return createHash('sha256').update(canonicalJson(payload)).digest('hex');
}

/** Load the candidate's published, completed-verification works. */
export async function loadEvidenceRows(db: Db, userId: string): Promise<EvidenceWorkRow[]> {
  const posts = await db.post.findMany({
    where: {
      authorId: userId,
      postType: 'work',
      status: 'published',
      deletedAt: null,
      workVerification: { status: 'completed' },
    },
    orderBy: { createdAt: 'desc' },
    take: MAX_WORKS * 2,
    select: {
      id: true,
      portfolio: {
        select: { title: true, shortDescription: true, workType: true, githubUrl: true },
      },
      workVerification: {
        select: {
          sourceType: true,
          confidence: true,
          workScore: true,
          scoreComponents: true,
          strongSignals: true,
          weakSignals: true,
          concerns: true,
          detectedSkills: true,
          skillScores: true,
          reportVersion: true,
          completedAt: true,
        },
      },
      workSubmission: {
        select: {
          repoFullName: true,
          repoUrl: true,
          branch: true,
          commitSha: true,
          lockedAt: true,
        },
      },
      assessmentReport: { select: { report: true } },
    },
  });
  const ids = posts.map((p) => p.id);
  const skills = ids.length
    ? await db.workSkill.findMany({
        where: { postId: { in: ids } },
        select: { postId: true, skill: true },
      })
    : [];
  const byPost = new Map<string, string[]>();
  for (const s of skills) byPost.set(s.postId, [...(byPost.get(s.postId) ?? []), s.skill]);
  return posts
    .filter((p) => p.portfolio && p.workVerification)
    .map((p) => ({
      postId: p.id,
      title: p.portfolio!.title,
      shortDescription: p.portfolio!.shortDescription,
      workType: p.portfolio!.workType,
      githubUrl: p.portfolio!.githubUrl,
      skills: byPost.get(p.id) ?? [],
      verification: { ...p.workVerification!, sourceType: p.workVerification!.sourceType },
      submission: p.workSubmission,
      assessment: p.assessmentReport?.report ?? null,
    }));
}

/** Freeze the candidate's evidence for one application (call inside its transaction). */
export async function writeEvidenceSnapshot(db: Db, applicationId: string, userId: string) {
  const payload = toEvidencePayload(await loadEvidenceRows(db, userId), new Date());
  await db.applicationEvidence.create({
    data: {
      applicationId,
      schemaVersion: payload.schemaVersion,
      payload: payload as unknown as Prisma.InputJsonValue,
      payloadSha256: payloadSha256(payload),
    },
  });
  return payload;
}
