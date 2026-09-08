import {
  buildSkillProfile,
  COSINE_CEILING,
  COSINE_FLOOR,
  jobProfileText,
  MATCH_WEIGHTS,
  normaliseCosine,
  scoreJob,
  seekerFamilies,
  seekerProfileText,
  SOURCE_WEIGHTS,
} from './match-scoring';
import { familiesForSkill, familyFit, jobFamilies, FAMILY_FACTORS } from './skill-families';

const NOW = new Date('2026-07-25T00:00:00Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

/** A backend engineer with verified evidence — the running example. */
function backendProfile() {
  return buildSkillProfile([
    { skill: 'python', source: 'verifiedWork', score: 88 },
    { skill: 'postgresql', source: 'verifiedWork', score: 82 },
    { skill: 'redis', source: 'verifiedWork', score: 74 },
    { skill: 'kubernetes', source: 'resume' },
    { skill: 'sql', source: 'resume' },
    { skill: 'django', source: 'claimedWork' },
  ]);
}

describe('buildSkillProfile', () => {
  it('takes the strongest source when a skill is claimed several ways', () => {
    const [only] = buildSkillProfile([
      { skill: 'python', source: 'profile' },
      { skill: 'python', source: 'resume' },
      { skill: 'python', source: 'verifiedWork', score: 100 },
    ]);
    expect(only.skill).toBe('python');
    expect(only.source).toBe('verifiedWork');
    expect(only.weight).toBeCloseTo(SOURCE_WEIGHTS.verifiedWork, 5);
  });

  it('does NOT let repetition across sources out-weigh a verified skill', () => {
    // The whole point of max-not-sum: spamming one skill everywhere must not
    // beat someone who actually proved it.
    const profile = buildSkillProfile([
      { skill: 'figma', source: 'profile' },
      { skill: 'figma', source: 'resume' },
      { skill: 'figma', source: 'claimedWork' },
      { skill: 'python', source: 'verifiedWork', score: 90 },
    ]);
    const figma = profile.find((s) => s.skill === 'figma')!;
    const python = profile.find((s) => s.skill === 'python')!;
    expect(python.weight).toBeGreaterThan(figma.weight);
  });

  it('scales a verified skill by its per-skill evidence score', () => {
    const [weak] = buildSkillProfile([{ skill: 'go', source: 'verifiedWork', score: 61 }]);
    const [strong] = buildSkillProfile([{ skill: 'go', source: 'verifiedWork', score: 100 }]);
    expect(weak.weight).toBeLessThan(strong.weight);
    expect(weak.weight).toBeCloseTo(0.61, 5);
  });

  it('treats a verified skill with a missing score as meeting the threshold', () => {
    // Works verified before per-skill scoring shipped carry no skill_scores
    // entry; they are still evidence-backed and must not drop out.
    const [s] = buildSkillProfile([{ skill: 'go', source: 'verifiedWork', score: null }]);
    expect(s.skill).toBe('go');
    expect(s.weight).toBeCloseTo(0.6, 5);
    expect(s.verified).toBe(true);
  });

  it('boosts with vouches but caps the boost', () => {
    const [none] = buildSkillProfile([{ skill: 'react', source: 'resume', vouchCount: 0 }]);
    const [some] = buildSkillProfile([{ skill: 'react', source: 'resume', vouchCount: 3 }]);
    const [many] = buildSkillProfile([{ skill: 'react', source: 'resume', vouchCount: 5000 }]);
    expect(some.weight).toBeGreaterThan(none.weight);
    expect(many.weight).toBeGreaterThan(some.weight);
    expect(many.weight / none.weight).toBeLessThanOrEqual(1.3 + 1e-9);
  });

  it('lowercases, trims and drops empty skills', () => {
    const profile = buildSkillProfile([
      { skill: '  PostgreSQL ', source: 'resume' },
      { skill: '   ', source: 'resume' },
    ]);
    expect(profile.map((s) => s.skill)).toEqual(['postgresql']);
  });
});

describe('skill families', () => {
  it('places databases in BOTH data and backend — the adjacency that matters', () => {
    expect(familiesForSkill('postgresql')).toEqual(expect.arrayContaining(['data', 'backend']));
  });

  it('classifies a job from its title even when skills are ambiguous', () => {
    const fams = jobFamilies('Senior UX Designer', ['figma', 'prototyping']);
    expect([...fams.entries()].sort((a, b) => b[1] - a[1])[0][0]).toBe('design');
  });

  it('scores same-family as 1, adjacent below that, unrelated at the floor', () => {
    const seeker = seekerFamilies(backendProfile());

    const backendJob = familyFit(seeker, jobFamilies('Backend Engineer', ['python', 'redis']));
    const dbJob = familyFit(seeker, jobFamilies('Database Engineer', ['postgresql', 'sql']));
    const designJob = familyFit(seeker, jobFamilies('UI/UX Designer', ['figma', 'prototyping']));

    expect(backendJob.factor).toBeGreaterThan(0.9);
    expect(dbJob.factor).toBeGreaterThan(designJob.factor);
    expect(designJob.factor).toBeLessThanOrEqual(FAMILY_FACTORS.adjacent);
  });

  it('ignores a stray off-discipline tag below the seeker-share threshold', () => {
    // One figma tag on an otherwise backend profile must not make design roles
    // look like a match.
    const profile = buildSkillProfile([
      { skill: 'python', source: 'verifiedWork', score: 90 },
      { skill: 'postgresql', source: 'verifiedWork', score: 90 },
      { skill: 'redis', source: 'verifiedWork', score: 90 },
      { skill: 'django', source: 'verifiedWork', score: 90 },
      { skill: 'kubernetes', source: 'verifiedWork', score: 90 },
      { skill: 'figma', source: 'claimedWork' },
    ]);
    const fit = familyFit(seekerFamilies(profile), jobFamilies('Product Designer', ['figma']));
    expect(fit.factor).toBeLessThan(FAMILY_FACTORS.adjacent);
  });

  it('stays neutral when neither side has taxonomy coverage', () => {
    const fit = familyFit(new Map(), jobFamilies('Chief of Staff', ['unknown-skill']));
    expect(fit.factor).toBe(1);
  });
});

describe('scoreJob', () => {
  const seeker = () => {
    const skills = backendProfile();
    return { skills, families: seekerFamilies(skills) };
  };

  const job = (over: Partial<Parameters<typeof scoreJob>[0]> = {}) => ({
    roleTitle: 'Backend Engineer',
    requiredSkills: ['python', 'postgresql'],
    postedAt: daysAgo(1),
    urgency: 'none',
    recruiterActive: false,
    cosine: null as number | null,
    ...over,
  });

  it('ranks a database role above a UI/UX role for a backend profile', () => {
    // The headline requirement.
    const db = scoreJob(
      job({ roleTitle: 'Database Engineer', requiredSkills: ['postgresql', 'sql'] }),
      seeker(),
      NOW,
    );
    const design = scoreJob(
      job({ roleTitle: 'UI/UX Designer', requiredSkills: ['figma', 'prototyping'] }),
      seeker(),
      NOW,
    );
    expect(db.score).toBeGreaterThan(design.score);
    expect(design.familyFactor).toBeLessThan(db.familyFactor);
  });

  it('ranks the on-discipline role above the adjacent one', () => {
    const backend = scoreJob(job(), seeker(), NOW);
    const db = scoreJob(
      job({ roleTitle: 'Data Engineer', requiredSkills: ['sql', 'airflow'] }),
      seeker(),
      NOW,
    );
    expect(backend.score).toBeGreaterThan(db.score);
  });

  it('reports which skills matched, flagging the verified ones', () => {
    const r = scoreJob(job({ requiredSkills: ['python', 'postgresql', 'rust'] }), seeker(), NOW);
    expect(r.matchedSkills.sort()).toEqual(['postgresql', 'python']);
    expect(r.matchedVerifiedSkills.sort()).toEqual(['postgresql', 'python']);
    // A résumé-only skill matches but is not "verified".
    const r2 = scoreJob(job({ requiredSkills: ['kubernetes'] }), seeker(), NOW);
    expect(r2.matchedSkills).toEqual(['kubernetes']);
    expect(r2.matchedVerifiedSkills).toEqual([]);
  });

  it('prefers the fresher of two otherwise identical jobs', () => {
    const fresh = scoreJob(job({ postedAt: daysAgo(0) }), seeker(), NOW);
    const stale = scoreJob(job({ postedAt: daysAgo(60) }), seeker(), NOW);
    expect(fresh.score).toBeGreaterThan(stale.score);
  });

  it('rewards urgency and recruiter responsiveness', () => {
    const plain = scoreJob(job(), seeker(), NOW);
    const hot = scoreJob(job({ urgency: 'hiring_urgently', recruiterActive: true }), seeker(), NOW);
    expect(hot.score).toBeGreaterThan(plain.score);
    expect(hot.signals).toBeCloseTo(1, 5);
  });

  it('redistributes the semantic weight onto lexical when no vector exists', () => {
    // A fully-matching job with no embedding must not be beaten by an
    // unrelated job just because the semantic term is missing.
    const noVec = scoreJob(job({ cosine: null }), seeker(), NOW);
    const withVec = scoreJob(job({ cosine: 1 }), seeker(), NOW);
    expect(noVec.semantic).toBe(0);
    expect(withVec.semantic).toBe(1);
    // Lexical is perfect in both, so the no-vector score should be close to the
    // perfect-cosine one rather than collapsing.
    expect(noVec.score).toBeGreaterThan(withVec.score * 0.9);
  });

  it('scores zero lexical when the job lists no skills', () => {
    const r = scoreJob(job({ requiredSkills: [] }), seeker(), NOW);
    expect(r.lexical).toBe(0);
    expect(r.matchedSkills).toEqual([]);
  });

  it('weights sum to 1 so the score stays within [0, 1]', () => {
    const total = Object.values(MATCH_WEIGHTS).reduce((a, b) => a + b, 0);
    expect(total).toBeCloseTo(1, 9);
    const best = scoreJob(
      job({ cosine: 1, urgency: 'hiring_urgently', recruiterActive: true, postedAt: NOW }),
      seeker(),
      NOW,
    );
    expect(best.score).toBeLessThanOrEqual(1);
    expect(best.score).toBeGreaterThan(0);
  });
});

describe('normaliseCosine', () => {
  it('spreads the model’s observed band across the full range', () => {
    expect(normaliseCosine(COSINE_FLOOR)).toBe(0);
    expect(normaliseCosine(COSINE_CEILING)).toBe(1);
    expect(normaliseCosine((COSINE_FLOOR + COSINE_CEILING) / 2)).toBeCloseTo(0.5, 5);
  });

  it('clamps outside the band instead of going negative or above 1', () => {
    expect(normaliseCosine(-1)).toBe(0);
    expect(normaliseCosine(1)).toBe(1);
  });

  it('keeps real llama-text-embed-v2 similarities inside a usable spread', () => {
    // Measured against the seeded catalogue: a backend profile scores 0.67 on
    // "Backend Engineer" and 0.22 on "UX Research Intern". If a model swap
    // flattens these to the same value, the semantic term is dead weight.
    const best = normaliseCosine(0.6706);
    const worst = normaliseCosine(0.2196);
    expect(best).toBeGreaterThan(0.7);
    expect(worst).toBeLessThan(0.1);
    expect(best - worst).toBeGreaterThan(0.6);
  });
});

describe('embedding text', () => {
  it('leads the seeker text with the headline, then weight-ordered skills', () => {
    const text = seekerProfileText('Backend Engineer', backendProfile());
    expect(text.startsWith('Backend Engineer')).toBe(true);
    expect(text).toContain('python');
    expect(text).toContain('Verified expertise:');
  });

  it('survives a missing headline', () => {
    expect(seekerProfileText(null, backendProfile())).toContain('Professional');
  });

  it('leads the job text with the role title and truncates long descriptions', () => {
    const text = jobProfileText({
      roleTitle: 'Backend Engineer',
      companyName: 'Lumen',
      tagline: null,
      skills: ['python'],
      description: 'x'.repeat(5000),
    });
    expect(text.startsWith('Backend Engineer')).toBe(true);
    expect(text.length).toBeLessThan(1500);
  });
});
