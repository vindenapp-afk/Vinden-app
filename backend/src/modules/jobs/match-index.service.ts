import { createHash } from 'crypto';
import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../lib/db/prisma.service';
import { HatchConfigService } from '../../lib/config/config.service';
import { VERIFIED_THRESHOLD } from '../../lib/verification/constants';
import {
  buildSkillProfile,
  jobProfileText,
  seekerFamilies,
  seekerProfileText,
  SkillClaim,
  WeightedSkill,
} from '../../lib/matching/match-scoring';

const EMBED_TIMEOUT_MS = 20_000;
/** Pinecone Inference's per-request cap for llama-text-embed-v2. */
const EMBED_BATCH = 96;

/**
 * Builds and stores the two vectors job matching ranks on:
 *
 *   job_embeddings         ← role title + skills + description
 *   seeker_match_profiles  ← verified work skills ∪ résumé keywords ∪ claimed
 *                            work skills ∪ profile skills, weight-collapsed
 *
 * Embeddings come from the ai-service sidecar (which owns the Pinecone key).
 * They are strictly OPTIONAL: when the sidecar has no key it answers 503, we
 * store the skill profile with a NULL vector, and matching runs lexical +
 * family only. That degradation is deliberate — the feed must never break
 * because a third-party embedding API is down.
 */
@Injectable()
export class MatchIndexService {
  private readonly logger = new Logger(MatchIndexService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: HatchConfigService,
  ) {}

  // ---- Seeker profile ------------------------------------------------------

  /**
   * Recompute one user's match profile. Called on work.published,
   * work.verification.completed and resume.parsed — anything that changes what
   * the user can evidence.
   */
  async rebuildSeekerProfile(userId: string): Promise<{ skills: number; embedded: boolean }> {
    const claims = await this.collectClaims(userId);
    const skills = buildSkillProfile(claims);
    const families = seekerFamilies(skills);

    const [user, resume] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId }, select: { headline: true } }),
      this.prisma.candidateResume.findUnique({ where: { userId }, select: { userId: true } }),
    ]);

    const text = seekerProfileText(user?.headline ?? null, skills);
    const hash = sha256(text);

    const existing = await this.prisma.seekerMatchProfile.findUnique({
      where: { userId },
      select: { contentHash: true, model: true },
    });
    // Nothing material changed and we already have a vector → skip the API call.
    if (existing?.contentHash === hash && existing.model) {
      return { skills: skills.length, embedded: true };
    }

    const vector = skills.length > 0 ? await this.embedOne(text, 'passage') : null;

    await this.prisma.$executeRaw`
      INSERT INTO seeker_match_profiles
        (user_id, embedding, skills, families, content_hash, model,
         skill_count, verified_skill_count, has_resume, updated_at)
      VALUES (
        ${userId}::uuid,
        ${vector ? toVectorLiteral(vector) : null}::vector,
        ${JSON.stringify(skills)}::jsonb,
        ${JSON.stringify(Object.fromEntries(families))}::jsonb,
        ${hash},
        ${vector ? this.embedModel() : null},
        ${skills.length},
        ${skills.filter((s) => s.verified).length},
        ${!!resume},
        now()
      )
      ON CONFLICT (user_id) DO UPDATE SET
        embedding = EXCLUDED.embedding,
        skills = EXCLUDED.skills,
        families = EXCLUDED.families,
        content_hash = EXCLUDED.content_hash,
        model = EXCLUDED.model,
        skill_count = EXCLUDED.skill_count,
        verified_skill_count = EXCLUDED.verified_skill_count,
        has_resume = EXCLUDED.has_resume,
        updated_at = now()`;

    return { skills: skills.length, embedded: !!vector };
  }

  /**
   * Gather every skill the user can point at, tagged by how it was established.
   * `buildSkillProfile` collapses duplicates by taking the strongest source.
   */
  private async collectClaims(userId: string): Promise<SkillClaim[]> {
    // Work skills on the user's own published works, with the verification
    // verdict alongside. Vinden overwrites work_skills with the verified set on
    // a completed run, so a skill on a verified work IS evidence-backed — the
    // per-skill score comes from work_verifications.skill_scores.
    const rows = await this.prisma.$queryRaw<
      { skill: string; verified: boolean; score: number | null; vouches: number }[]
    >`
      SELECT ws.skill                                        AS "skill",
             (wv.status = 'completed' AND wv.confidence >= ${VERIFIED_THRESHOLD}) AS "verified",
             (
               SELECT (elem->>'score')::int
               FROM jsonb_array_elements(COALESCE(wv.skill_scores, '[]'::jsonb)) elem
               WHERE lower(elem->>'skill') = ws.skill
               LIMIT 1
             )                                               AS "score",
             (
               SELECT COUNT(DISTINCT v.voucher_id)::int
               FROM work_vouches v
               WHERE v.post_id = ws.post_id AND v.skill = ws.skill
             )                                               AS "vouches"
      FROM work_skills ws
      JOIN posts p ON p.id = ws.post_id
      LEFT JOIN work_verifications wv ON wv.post_id = ws.post_id
      WHERE p.author_id = ${userId}::uuid
        AND p.deleted_at IS NULL
        AND p.status = 'published'`;

    const claims: SkillClaim[] = rows.map((r) => ({
      skill: r.skill,
      source: r.verified ? 'verifiedWork' : 'claimedWork',
      // Null is fine: buildSkillProfile falls back to VERIFIED_THRESHOLD for a
      // verified work whose skill_scores predate per-skill scoring.
      score: r.verified ? r.score : null,
      vouchCount: r.vouches,
    }));

    const [resume, profileSkills] = await Promise.all([
      this.prisma.candidateResume.findUnique({ where: { userId }, select: { keywords: true } }),
      this.prisma.userSkill.findMany({ where: { userId }, select: { skill: true } }),
    ]);

    for (const k of ((resume?.keywords as string[]) ?? [])) {
      claims.push({ skill: k, source: 'resume' });
    }
    for (const s of profileSkills) {
      claims.push({ skill: s.skill, source: 'profile' });
    }
    return claims;
  }

  // ---- Job embeddings ------------------------------------------------------

  /** Embed one job. No-op when the text is unchanged since the last run. */
  async indexJob(jobId: string): Promise<boolean> {
    const [job] = await this.prisma.$queryRaw<
      {
        roleTitle: string;
        description: string | null;
        companyName: string;
        tagline: string | null;
        status: string;
        deletedAt: Date | null;
      }[]
    >`
      SELECT j.role_title AS "roleTitle", j.description AS "description",
             c.name AS "companyName", c.tagline AS "tagline",
             j.status::text AS "status", j.deleted_at AS "deletedAt"
      FROM jobs j JOIN companies c ON c.id = j.company_id
      WHERE j.id = ${jobId}::uuid`;

    // Dropped or unlistable → remove the vector rather than let it rank.
    if (!job || job.deletedAt || job.status === 'draft') {
      await this.prisma.jobEmbedding.deleteMany({ where: { jobId } });
      return false;
    }

    const skills = await this.prisma.jobSkillRequired.findMany({
      where: { jobId },
      select: { skill: true },
    });
    const text = jobProfileText({
      roleTitle: job.roleTitle,
      companyName: job.companyName,
      tagline: job.tagline,
      skills: skills.map((s) => s.skill),
      description: job.description,
    });
    const hash = sha256(text);

    const existing = await this.prisma.jobEmbedding.findUnique({
      where: { jobId },
      select: { contentHash: true },
    });
    if (existing?.contentHash === hash) return false;

    const vector = await this.embedOne(text, 'passage');
    if (!vector) return false; // sidecar unavailable — leave the old row alone

    await this.writeJobVector(jobId, vector, hash);
    return true;
  }

  /** Bulk path for the backfill script — batches to Pinecone's request cap. */
  async indexJobsBatch(jobIds: string[]): Promise<number> {
    let written = 0;
    for (let i = 0; i < jobIds.length; i += EMBED_BATCH) {
      const slice = jobIds.slice(i, i + EMBED_BATCH);
      for (const id of slice) {
        if (await this.indexJob(id)) written++;
      }
    }
    return written;
  }

  private async writeJobVector(jobId: string, vector: number[], hash: string) {
    await this.prisma.$executeRaw`
      INSERT INTO job_embeddings (job_id, embedding, model, content_hash, updated_at)
      VALUES (${jobId}::uuid, ${toVectorLiteral(vector)}::vector, ${this.embedModel()}, ${hash}, now())
      ON CONFLICT (job_id) DO UPDATE SET
        embedding = EXCLUDED.embedding,
        model = EXCLUDED.model,
        content_hash = EXCLUDED.content_hash,
        updated_at = now()`;
  }

  // ---- Sidecar -------------------------------------------------------------

  private embedModel(): string {
    return this.config.get('EMBED_MODEL');
  }

  /** Embed a single text. Returns null on any sidecar failure — never throws. */
  async embedOne(text: string, inputType: 'passage' | 'query'): Promise<number[] | null> {
    const vectors = await this.embed([text], inputType);
    return vectors?.[0] ?? null;
  }

  async embed(texts: string[], inputType: 'passage' | 'query'): Promise<number[][] | null> {
    if (texts.length === 0) return [];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), EMBED_TIMEOUT_MS);
    try {
      const res = await fetch(`${this.config.get('AI_SERVICE_URL')}/v1/embed`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Service-Token': this.config.get('AI_SERVICE_TOKEN'),
        },
        body: JSON.stringify({ texts, input_type: inputType }),
        signal: controller.signal,
      });
      if (res.status === 503) {
        // No embedding key configured — expected in dev; matching stays lexical.
        this.logger.debug('Embeddings not configured; storing profile without a vector');
        return null;
      }
      if (!res.ok) {
        this.logger.warn(`ai-service /v1/embed returned ${res.status}`);
        return null;
      }
      const payload = (await res.json()) as { vectors: number[][] };
      return payload.vectors ?? null;
    } catch (err) {
      this.logger.warn(`ai-service /v1/embed unreachable: ${(err as Error).message}`);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
}

/** pgvector accepts the literal `[0.1,0.2,...]`; Prisma binds it as text. */
export function toVectorLiteral(vector: number[]): string {
  return `[${vector.join(',')}]`;
}

function sha256(s: string): string {
  return createHash('sha256').update(s).digest('hex');
}

/** Re-exported so the feed can type the stored JSON without importing the lib twice. */
export type StoredSkill = WeightedSkill;
export type { Prisma };
