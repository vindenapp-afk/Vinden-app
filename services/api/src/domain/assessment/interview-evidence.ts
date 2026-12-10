/**
 * What the interviewer is told about the project: built from the stored
 * verification report of the submitted work. Only project facts (repo,
 * commit, languages, technologies, complexity notes, commit messages); no
 * names, emails or ownership details.
 */
export interface InterviewEvidence {
  title: string;
  summary: string | null;
  repo: string | null;
  commit_sha: string | null;
  languages: string[];
  technologies: string[];
  complexity_reasons: string[];
  commit_messages: string[];
  claimed_skills: string[];
}

const strings = (v: unknown, max: number, len = 120): string[] =>
  Array.isArray(v)
    ? v
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        .map((x) => x.trim().slice(0, len))
        .slice(0, max)
    : [];

export function buildInterviewEvidence(input: {
  title: string;
  summary: string | null;
  skills: string[];
  submission: { repoFullName: string; commitSha: string } | null;
  stepOutputs: unknown;
}): InterviewEvidence {
  type Obj = Record<string, unknown>;
  const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {});
  const so = obj(input.stepOutputs);
  const source = obj(so.source);
  const commitLog = Array.isArray(source.commit_log) ? source.commit_log : [];
  return {
    title: input.title.slice(0, 120),
    summary: input.summary?.slice(0, 300) ?? null,
    repo: input.submission?.repoFullName ?? null,
    commit_sha: input.submission?.commitSha ?? null,
    languages: Object.keys(obj(source.languages)).slice(0, 10),
    technologies: strings(so.detected_technologies, 15, 60),
    complexity_reasons: strings(obj(so.complexity).reasons, 6, 200),
    commit_messages: strings(
      commitLog.map((c) => obj(c).message),
      15,
    ),
    claimed_skills: strings(input.skills, 10, 60),
  };
}
