import {
  canonicalizeSkills,
  canonicalizeSkillScores,
  computeSkillEvidence,
  normalizeSkill,
} from './skills';

describe('normalizeSkill', () => {
  it('lowercases, trims, collapses whitespace', () => {
    expect(normalizeSkill('  PostgreSQL  ')).toBe('postgresql');
    expect(normalizeSkill('Machine   Learning')).toBe('machine learning');
  });

  it('applies the alias map (react.js/reactjs → react)', () => {
    expect(normalizeSkill('React.js')).toBe('react');
    expect(normalizeSkill('ReactJS')).toBe('react');
    expect(normalizeSkill('Postgres')).toBe('postgresql');
    expect(normalizeSkill('k8s')).toBe('kubernetes');
  });

  it('keeps + and # (c++, c#)', () => {
    expect(normalizeSkill('C++')).toBe('c++');
    expect(normalizeSkill('C#')).toBe('c#');
  });

  it('strips wrapping punctuation', () => {
    expect(normalizeSkill('"docker"')).toBe('docker');
  });
});

describe('canonicalizeSkills', () => {
  it('dedupes across aliases and caps the list', () => {
    expect(canonicalizeSkills(['React', 'react.js', 'ReactJS', 'NestJS'])).toEqual([
      'react',
      'nestjs',
    ]);
  });

  it('drops non-strings and empties', () => {
    expect(canonicalizeSkills(['', '  ', 'go', 42 as unknown as string])).toEqual(['go']);
  });
});

describe('canonicalizeSkillScores', () => {
  it('normalizes names, rounds + clamps scores to 0..100', () => {
    expect(
      canonicalizeSkillScores([
        { skill: 'React.js', score: 82.6 },
        { skill: 'Go', score: 250 },
        { skill: 'Rust', score: -5 },
      ]),
    ).toEqual([
      { skill: 'react', score: 83 },
      { skill: 'go', score: 100 },
      { skill: 'rust', score: 0 },
    ]);
  });

  it('dedupes across aliases (first wins) and drops garbage entries', () => {
    expect(
      canonicalizeSkillScores([
        { skill: 'react', score: 70 },
        { skill: 'ReactJS', score: 10 },
        { skill: 42, score: 50 },
        { skill: 'zig', score: 'high' },
        'not-an-object',
        null,
      ]),
    ).toEqual([{ skill: 'react', score: 70 }]);
  });

  it('non-array input → empty', () => {
    expect(canonicalizeSkillScores(null)).toEqual([]);
    expect(canonicalizeSkillScores({ skill: 'x', score: 1 })).toEqual([]);
  });
});

describe('computeSkillEvidence (§0-13 read-time intersection)', () => {
  it('flags declared tags backed by detections (alias-aware)', () => {
    const { skills, suggestedSkills } = computeSkillEvidence(
      ['react.js', 'copywriting'],
      ['react', 'postgresql'],
    );
    expect(skills).toEqual([
      { skill: 'react.js', evidenceBacked: true, score: null },
      { skill: 'copywriting', evidenceBacked: false, score: null },
    ]);
    expect(suggestedSkills).toEqual(['postgresql']);
  });

  it('attaches per-skill scores alias-aware; unscored tags stay null', () => {
    const { skills } = computeSkillEvidence(
      ['React.js', 'copywriting'],
      ['react'],
      [{ skill: 'react', score: 82 }],
    );
    expect(skills).toEqual([
      { skill: 'React.js', evidenceBacked: true, score: 82 },
      { skill: 'copywriting', evidenceBacked: false, score: null },
    ]);
  });

  it('editing tags after verification cannot leave stale flags (pure recompute)', () => {
    const after = computeSkillEvidence(['postgresql'], ['react', 'postgresql']);
    expect(after.skills).toEqual([
      { skill: 'postgresql', evidenceBacked: true, score: null },
    ]);
    expect(after.suggestedSkills).toEqual(['react']);
  });

  it('empty declared → everything suggested', () => {
    const result = computeSkillEvidence([], ['docker']);
    expect(result.skills).toEqual([]);
    expect(result.suggestedSkills).toEqual(['docker']);
  });
});
