/**
 * Role-specific assessment report (blueprint section 5). Five dimensions, each
 * with its own score, confidence, sources, evidence and limitation; no single
 * opaque score. The role-fit summary is a weighted view over the dimensions
 * that were actually assessed, never a replacement for them.
 *
 * Pure: the caller loads verification, interview and sandbox results.
 */
import { OWNERSHIP_CAP } from '../verification/constants';

export const REPORT_VERSION = 'assessment-v1';

export const DIMENSIONS = [
  'code_quality',
  'functional_correctness',
  'technical_understanding',
  'project_ownership',
  'problem_solving_communication',
] as const;
export type Dimension = (typeof DIMENSIONS)[number];

export const DIMENSION_LABELS: Record<Dimension, string> = {
  code_quality: 'Code quality & engineering',
  functional_correctness: 'Functional correctness',
  technical_understanding: 'Technical understanding',
  project_ownership: 'Project ownership',
  problem_solving_communication: 'Problem-solving & communication',
};

/** Relative weight per role family, used only for the role-fit summary. Rows sum to 1. */
export const ROLE_WEIGHTS: Record<string, Record<Dimension, number>> = {
  backend: {
    code_quality: 0.25,
    functional_correctness: 0.25,
    technical_understanding: 0.25,
    project_ownership: 0.15,
    problem_solving_communication: 0.1,
  },
  frontend: {
    code_quality: 0.25,
    functional_correctness: 0.2,
    technical_understanding: 0.2,
    project_ownership: 0.15,
    problem_solving_communication: 0.2,
  },
  fullstack: {
    code_quality: 0.25,
    functional_correctness: 0.2,
    technical_understanding: 0.25,
    project_ownership: 0.15,
    problem_solving_communication: 0.15,
  },
  data_ml: {
    code_quality: 0.15,
    functional_correctness: 0.2,
    technical_understanding: 0.35,
    project_ownership: 0.15,
    problem_solving_communication: 0.15,
  },
  mobile: {
    code_quality: 0.25,
    functional_correctness: 0.25,
    technical_understanding: 0.2,
    project_ownership: 0.15,
    problem_solving_communication: 0.15,
  },
  devops: {
    code_quality: 0.2,
    functional_correctness: 0.3,
    technical_understanding: 0.25,
    project_ownership: 0.15,
    problem_solving_communication: 0.1,
  },
};

/** Verification-based and interview-based views further apart than this are flagged. */
export const DISAGREEMENT_GAP = 30;

export interface VerificationInput {
  confidence: number | null;
  workScore: number | null;
  scoreComponents: { ownership?: number; complexityLevel?: string } | null;
  strongSignals: { code?: string; message?: string }[];
  weakSignals: { code?: string; message?: string }[];
  complexityReasons: string[];
  completedAt: Date | null;
}

export interface InterviewTurnInput {
  idx: number;
  question: string;
  focus: string;
  answer: string;
  evaluation: {
    // null or missing: the model gave no usable score for this answer.
    technical_understanding?: number | null;
    ownership?: number | null;
    communication?: number | null;
    strengths?: string[];
    gaps?: string[];
    summary?: string;
  };
}

export interface SandboxInput {
  buildOk: boolean;
  testsPassed: number;
  testsFailed: number;
  logExcerpt: string;
}

export interface DimensionResult {
  key: Dimension;
  label: string;
  assessed: boolean;
  score: number | null; // 0..100
  confidence: number; // 0..1
  sources: { source: 'verification' | 'interview' | 'sandbox'; score: number }[];
  evidence: string[];
  limitation: string | null;
}

export interface AssessmentReport {
  version: string;
  roleFamily: string;
  dimensions: DimensionResult[];
  roleFit: { score: number | null; coverage: number; weights: Record<Dimension, number> };
  disagreements: { dimension: Dimension; verification: number; interview: number; note: string }[];
  strengths: string[];
  improvements: string[];
  feedback: string;
  interviewExcerpts: { question: string; answer: string; summary: string }[];
  trace: {
    commitSha: string | null;
    verificationCompletedAt: string | null;
    sessionId: string | null;
  };
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
/** The numeric scores only: a missing (null) turn score is skipped, never read as 0. */
const scored = (xs: unknown[]) =>
  xs.filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
const round = (x: number) => Math.round(x);
const clamp = (x: number) => Math.max(0, Math.min(100, x));
const msgs = (list: { message?: string }[]) =>
  list.map((s) => s.message).filter((m): m is string => !!m);
const uniq = (xs: string[]) => [...new Set(xs.map((x) => x.trim()).filter(Boolean))];

export function buildAssessmentReport(input: {
  roleFamily: string;
  verification: VerificationInput;
  turns: InterviewTurnInput[];
  sandbox: SandboxInput | null;
  commitSha: string | null;
  sessionId: string | null;
}): AssessmentReport {
  const v = input.verification;
  const turns = input.turns.filter((t) => t.evaluation);
  const interviewConfidence = Math.min(1, turns.length / 4);
  const ev = (key: 'technical_understanding' | 'ownership' | 'communication') =>
    mean(scored(turns.map((t) => t.evaluation[key])));

  const tech = ev('technical_understanding');
  const ownInterview = ev('ownership');
  const comm = ev('communication');
  const problemTurns = turns.filter((t) => t.focus === 'problem_solving');
  const problemTech = mean(scored(problemTurns.map((t) => t.evaluation.technical_understanding)));
  const ownVerification =
    v.scoreComponents?.ownership != null
      ? clamp((v.scoreComponents.ownership / OWNERSHIP_CAP) * 100)
      : null;
  const codeQuality = v.workScore != null ? clamp(v.workScore) : null;

  const dims: DimensionResult[] = [];
  const push = (d: Omit<DimensionResult, 'label'>) =>
    dims.push({ ...d, label: DIMENSION_LABELS[d.key] });

  push({
    key: 'code_quality',
    assessed: codeQuality != null,
    score: codeQuality != null ? round(codeQuality) : null,
    confidence: codeQuality != null ? 0.5 : 0,
    sources: codeQuality != null ? [{ source: 'verification', score: round(codeQuality) }] : [],
    evidence: uniq([
      ...v.complexityReasons,
      ...msgs(v.strongSignals),
      ...msgs(v.weakSignals),
    ]).slice(0, 8),
    limitation:
      'Static analysis of the repository at the submitted commit; the code was not executed.',
  });

  if (input.sandbox) {
    const s = input.sandbox;
    const totalTests = s.testsPassed + s.testsFailed;
    const score = !s.buildOk
      ? 0
      : totalTests === 0
        ? 50
        : round((100 * s.testsPassed) / totalTests);
    push({
      key: 'functional_correctness',
      assessed: true,
      score,
      confidence: totalTests === 0 ? 0.3 : 0.8,
      sources: [{ source: 'sandbox', score }],
      evidence: [
        s.buildOk ? 'Build succeeded' : 'Build failed',
        `${s.testsPassed} tests passed, ${s.testsFailed} failed`,
      ],
      limitation: totalTests === 0 ? "The project's own test command ran no tests." : null,
    });
  } else {
    push({
      key: 'functional_correctness',
      assessed: false,
      score: null,
      confidence: 0,
      sources: [],
      evidence: [],
      limitation: 'Not assessed: the project was not executed (sandbox verification is off).',
    });
  }

  push({
    key: 'technical_understanding',
    assessed: tech != null,
    score: tech != null ? round(tech) : null,
    confidence: tech != null ? interviewConfidence : 0,
    sources: tech != null ? [{ source: 'interview', score: round(tech) }] : [],
    evidence: uniq(turns.flatMap((t) => t.evaluation.strengths ?? [])).slice(0, 6),
    limitation: tech == null ? 'Not assessed: no interview answers were evaluated.' : null,
  });

  const ownSources = [
    ...(ownVerification != null
      ? [{ source: 'verification' as const, score: round(ownVerification) }]
      : []),
    ...(ownInterview != null ? [{ source: 'interview' as const, score: round(ownInterview) }] : []),
  ];
  const ownScore = mean(ownSources.map((s) => s.score));
  push({
    key: 'project_ownership',
    assessed: ownScore != null,
    score: ownScore != null ? round(ownScore) : null,
    confidence: ownSources.length === 2 ? 0.7 : ownSources.length === 1 ? 0.4 : 0,
    sources: ownSources,
    evidence: msgs(v.strongSignals).slice(0, 4),
    limitation:
      ownSources.length === 2
        ? null
        : 'Only one of repository ownership signals and interview answers was available.',
  });

  const psc = mean([comm, problemTech].filter((x): x is number => x != null));
  push({
    key: 'problem_solving_communication',
    assessed: psc != null,
    score: psc != null ? round(psc) : null,
    confidence: psc != null ? interviewConfidence : 0,
    sources: psc != null ? [{ source: 'interview', score: round(psc) }] : [],
    evidence: uniq(turns.map((t) => t.evaluation.summary ?? '')).slice(0, 4),
    limitation: psc == null ? 'Not assessed: no interview answers were evaluated.' : null,
  });

  // Disagreements between what the code shows and what the interview shows.
  const disagreements: AssessmentReport['disagreements'] = [];
  if (codeQuality != null && tech != null && Math.abs(codeQuality - tech) > DISAGREEMENT_GAP) {
    disagreements.push({
      dimension: 'technical_understanding',
      verification: round(codeQuality),
      interview: round(tech),
      note:
        tech > codeQuality
          ? 'The interview shows stronger understanding than the repository analysis.'
          : 'The repository analysis is stronger than the understanding shown in the interview.',
    });
  }
  if (
    ownVerification != null &&
    ownInterview != null &&
    Math.abs(ownVerification - ownInterview) > DISAGREEMENT_GAP
  ) {
    disagreements.push({
      dimension: 'project_ownership',
      verification: round(ownVerification),
      interview: round(ownInterview),
      note:
        ownInterview > ownVerification
          ? 'The candidate explains the project well, but repository signals of authorship are weak.'
          : 'Repository signals point to the candidate, but the interview shows little first-hand ownership.',
    });
  }

  const weights = ROLE_WEIGHTS[input.roleFamily] ?? ROLE_WEIGHTS.fullstack;
  const assessed = dims.filter((d) => d.assessed && d.score != null);
  const coverage = assessed.reduce((a, d) => a + weights[d.key], 0);
  const roleFit =
    coverage > 0
      ? round(assessed.reduce((a, d) => a + weights[d.key] * (d.score as number), 0) / coverage)
      : null;

  const strengths = uniq([
    ...turns.flatMap((t) => t.evaluation.strengths ?? []),
    ...msgs(v.strongSignals),
  ]).slice(0, 6);
  const improvements = uniq([
    ...turns.flatMap((t) => t.evaluation.gaps ?? []),
    ...msgs(v.weakSignals),
  ]).slice(0, 6);
  const best = [...assessed].sort((a, b) => (b.score as number) - (a.score as number))[0];
  const worst = [...assessed].sort((a, b) => (a.score as number) - (b.score as number))[0];
  const feedback =
    best && worst && best.key !== worst.key
      ? `Strongest area: ${best.label.toLowerCase()}. Most room to grow: ${worst.label.toLowerCase()}.`
      : best
        ? `Assessed area: ${best.label.toLowerCase()}.`
        : 'Not enough evidence for feedback yet.';

  return {
    version: REPORT_VERSION,
    roleFamily: input.roleFamily,
    dimensions: dims,
    roleFit: { score: roleFit, coverage: Math.round(coverage * 100) / 100, weights },
    disagreements,
    strengths,
    improvements,
    feedback,
    interviewExcerpts: turns.map((t) => ({
      question: t.question,
      answer: t.answer.slice(0, 600),
      summary: t.evaluation.summary ?? '',
    })),
    trace: {
      commitSha: input.commitSha,
      verificationCompletedAt: v.completedAt?.toISOString() ?? null,
      sessionId: input.sessionId,
    },
  };
}

/**
 * The candidate's development view (blueprint 5.2): scores, strengths,
 * improvement areas and general feedback. No evidence details, interview
 * excerpts, disagreement notes or role weights. A dimension's limitation is
 * shown even when it was assessed, so the candidate sees the same caveat a
 * company does.
 */
export function candidateView(r: AssessmentReport) {
  return {
    version: r.version,
    roleFamily: r.roleFamily,
    dimensions: r.dimensions.map((d) => ({
      key: d.key,
      label: d.label,
      assessed: d.assessed,
      score: d.score,
      limitation: d.limitation ?? null,
    })),
    strengths: r.strengths,
    improvements: r.improvements,
    feedback: r.feedback,
  };
}

/** The company's complete view: everything in the report. */
export function companyView(r: AssessmentReport) {
  return r;
}
