import {
  canonicalSkill,
  expandSkillVariants,
  sameSkill,
  skillVariants,
} from './skill-aliases';
import { familiesForSkill } from './skill-families';
import { buildSkillProfile, scoreJob, seekerFamilies } from './match-scoring';

describe('canonicalSkill', () => {
  it('resolves common spelling drift between CVs and job postings', () => {
    expect(canonicalSkill('postgres')).toBe('postgresql');
    expect(canonicalSkill('Postgres')).toBe('postgresql');
    expect(canonicalSkill('k8s')).toBe('kubernetes');
    expect(canonicalSkill('js')).toBe('javascript');
  });

  it('collapses punctuation and spacing variants', () => {
    expect(canonicalSkill('node.js')).toBe('node.js');
    expect(canonicalSkill('nodejs')).toBe('node.js');
    expect(canonicalSkill('node js')).toBe('node.js');
    expect(canonicalSkill('NODE.JS')).toBe('node.js');
  });

  it('keeps symbol-bearing names intact', () => {
    // Stripping '+'/'#' would collapse both of these to "c".
    expect(canonicalSkill('c++')).toBe('c++');
    expect(canonicalSkill('c#')).toBe('c#');
    expect(canonicalSkill('csharp')).toBe('c#');
  });

  it('passes unknown skills through untouched rather than guessing', () => {
    expect(canonicalSkill('langgraph')).toBe('langgraph');
    expect(canonicalSkill('  Some Niche Tool ')).toBe('some niche tool');
  });

  it('does NOT conflate genuinely different skills', () => {
    // The reason this is a hand-written table and not fuzzy matching.
    expect(sameSkill('java', 'javascript')).toBe(false);
    expect(sameSkill('react', 'react native')).toBe(false);
    expect(sameSkill('go', 'mongodb')).toBe(false);
  });

  it('handles empty input', () => {
    expect(canonicalSkill('   ')).toBe('');
    expect(skillVariants('  ')).toEqual([]);
  });
});

describe('skillVariants', () => {
  it('lists every spelling so a SQL IN-list can match authored job tags', () => {
    const v = skillVariants('postgres');
    expect(v).toEqual(expect.arrayContaining(['postgres', 'postgresql', 'psql']));
  });

  it('includes an unknown skill as itself', () => {
    expect(skillVariants('langgraph')).toEqual(['langgraph']);
  });

  it('dedupes across a whole evidence set', () => {
    const out = expandSkillVariants(['postgres', 'postgresql']);
    expect(out.filter((s) => s === 'postgresql')).toHaveLength(1);
  });
});

describe('alias-aware matching', () => {
  it('lets an alias spelling resolve to its family', () => {
    // Without canonicalisation "k8s" is unknown and contributes no discipline.
    expect(familiesForSkill('k8s')).toEqual(familiesForSkill('kubernetes'));
    expect(familiesForSkill('postgres')).toEqual(expect.arrayContaining(['data', 'backend']));
  });

  it('collapses alias spellings into one profile entry, keeping the best source', () => {
    const profile = buildSkillProfile([
      { skill: 'postgres', source: 'resume' },
      { skill: 'postgresql', source: 'verifiedWork', score: 90 },
    ]);
    expect(profile).toHaveLength(1);
    expect(profile[0].skill).toBe('postgresql');
    expect(profile[0].verified).toBe(true);
  });

  it('scores a CV saying "postgres" against a job asking for "postgresql"', () => {
    // The regression this was built for: exact equality scored this zero.
    const skills = buildSkillProfile([
      { skill: 'postgres', source: 'resume' },
      { skill: 'k8s', source: 'resume' },
    ]);
    const r = scoreJob(
      {
        roleTitle: 'Backend Engineer',
        requiredSkills: ['postgresql', 'kubernetes'],
        postedAt: new Date(),
        urgency: 'none',
        recruiterActive: false,
        cosine: null,
      },
      { skills, families: seekerFamilies(skills) },
    );
    expect(r.lexical).toBeGreaterThan(0);
    expect(r.matchedSkills.sort()).toEqual(['kubernetes', 'postgresql']);
  });

  it('reports the JOB’s wording in matchedSkills, not the seeker’s', () => {
    // The chip should read as the posting wrote it.
    const skills = buildSkillProfile([{ skill: 'postgres', source: 'resume' }]);
    const r = scoreJob(
      {
        roleTitle: 'Backend Engineer',
        requiredSkills: ['PostgreSQL'],
        postedAt: new Date(),
        urgency: 'none',
        recruiterActive: false,
        cosine: null,
      },
      { skills, families: seekerFamilies(skills) },
    );
    expect(r.matchedSkills).toEqual(['postgresql']);
  });

  it('still does not match across unrelated skills', () => {
    const skills = buildSkillProfile([{ skill: 'java', source: 'resume' }]);
    const r = scoreJob(
      {
        roleTitle: 'Frontend Engineer',
        requiredSkills: ['javascript'],
        postedAt: new Date(),
        urgency: 'none',
        recruiterActive: false,
        cosine: null,
      },
      { skills, families: seekerFamilies(skills) },
    );
    expect(r.matchedSkills).toEqual([]);
  });
});
