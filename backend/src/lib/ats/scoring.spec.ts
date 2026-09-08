import {
  ATS_WEIGHTS,
  scoreApplication,
  AtsSeekerInput,
  experienceLevelScore,
  profileCompletenessScore,
} from './scoring';

const emptySeeker: AtsSeekerInput = {
  skills: [],
  resumeKeywords: [],
  headline: null,
  roleProfiles: [],
  portfolios: [],
  hasAvatar: false,
  hasResume: false,
  experienceCount: 0,
  educationCount: 0,
  socialLinkCount: 0,
};

const completeSeeker: AtsSeekerInput = {
  skills: ['python', 'redis', 'go'],
  resumeKeywords: [],
  headline: 'Backend Engineer',
  roleProfiles: [{ jobTitle: 'engineer', primarySkill: 'python', experienceLevel: 'senior' }],
  portfolios: [
    { title: 'API', shortDescription: 'python etl', workType: 'code', projectCategory: null },
  ],
  hasAvatar: true,
  hasResume: true,
  experienceCount: 2,
  educationCount: 1,
  socialLinkCount: 1,
};

describe('scoreApplication (v1)', () => {
  it('weights sum to 1 (sanity)', () => {
    const sum =
      ATS_WEIGHTS.skill +
      ATS_WEIGHTS.roleFit +
      ATS_WEIGHTS.portfolio +
      ATS_WEIGHTS.experience +
      ATS_WEIGHTS.completeness;
    expect(sum).toBeCloseTo(1);
  });

  it('empty seeker: skill/portfolio/completeness 0, no title token ⇒ experience 50', () => {
    const scores = scoreApplication(
      { requiredSkills: ['python', 'redis'], roleTitle: 'backend engineer' },
      emptySeeker,
    );
    expect(scores.skillMatchScore).toBe(0);
    expect(scores.portfolioRelevanceScore).toBe(0);
    expect(scores.profileCompletenessScore).toBe(0);
    expect(scores.experienceLevelScore).toBe(50);
    // blend = .4*0 + .2*0(roleFit) + .2*0 + .1*50 + .1*0 = 5
    expect(scores.matchScore).toBe(5);
  });

  it('full skill + full role fit + no portfolio + neutral experience', () => {
    const scores = scoreApplication(
      { requiredSkills: ['python', 'redis'], roleTitle: 'backend engineer' },
      { ...emptySeeker, skills: ['python', 'redis'], headline: 'Backend Engineer' },
    );
    expect(scores.skillMatchScore).toBe(100);
    expect(scores.portfolioRelevanceScore).toBe(0);
    expect(scores.experienceLevelScore).toBe(50); // no seniority token in title
    expect(scores.profileCompletenessScore).toBe(10); // headline only
    // blend = .4*100 + .2*100 + .2*0 + .1*50 + .1*10 = 40+20+0+5+1 = 66
    expect(scores.matchScore).toBe(66);
  });

  it('résumé keywords count identically to user_skills', () => {
    const viaSkills = scoreApplication(
      { requiredSkills: ['python', 'redis'], roleTitle: 'engineer' },
      { ...emptySeeker, skills: ['python', 'redis'] },
    );
    const viaKeywords = scoreApplication(
      { requiredSkills: ['python', 'redis'], roleTitle: 'engineer' },
      { ...emptySeeker, resumeKeywords: ['python', 'redis'] },
    );
    expect(viaKeywords).toEqual(viaSkills);
  });

  it('partial skill overlap is a proportional set-coverage ratio', () => {
    const scores = scoreApplication(
      { requiredSkills: ['python', 'redis', 'kafka', 'aws'], roleTitle: 'engineer' },
      { ...emptySeeker, skills: ['python', 'redis'] },
    );
    expect(scores.skillMatchScore).toBe(50);
  });

  it('skill matching is case-insensitive and trimmed', () => {
    const scores = scoreApplication(
      { requiredSkills: ['Python', ' Redis '], roleTitle: 'engineer' },
      { ...emptySeeker, resumeKeywords: ['python', 'REDIS'] },
    );
    expect(scores.skillMatchScore).toBe(100);
  });

  it('portfolio relevance = job-token coverage by portfolio text', () => {
    const scores = scoreApplication(
      { requiredSkills: ['python'], roleTitle: 'data scientist' },
      {
        ...emptySeeker,
        portfolios: [
          {
            title: 'Data Pipeline',
            shortDescription: 'python etl',
            workType: 'code',
            projectCategory: null,
          },
        ],
      },
    );
    // jobTokens = {python, data, scientist}; portfolio covers python + data ⇒ 2/3
    expect(scores.portfolioRelevanceScore).toBe(67);
  });

  it('zero required skills ⇒ skill score 0 (no division by zero)', () => {
    const scores = scoreApplication(
      { requiredSkills: [], roleTitle: 'engineer' },
      { ...emptySeeker, skills: ['python'] },
    );
    expect(scores.skillMatchScore).toBe(0);
  });

  it('is deterministic — identical inputs, identical integers', () => {
    const run = () =>
      scoreApplication(
        { requiredSkills: ['python', 'go'], roleTitle: 'senior backend engineer' },
        completeSeeker,
      );
    expect(run()).toEqual(run());
  });
});

describe('profileCompletenessScore', () => {
  it('a fully-populated profile scores 100', () => {
    expect(profileCompletenessScore(completeSeeker)).toBe(100);
  });

  it('an empty profile scores 0', () => {
    expect(profileCompletenessScore(emptySeeker)).toBe(0);
  });

  it('is the sum of matched checklist weights', () => {
    // headline (10) + avatar (10) + résumé (20) = 40
    const partial: AtsSeekerInput = {
      ...emptySeeker,
      headline: 'x',
      hasAvatar: true,
      hasResume: true,
    };
    expect(profileCompletenessScore(partial)).toBe(40);
  });
});

describe('experienceLevelScore', () => {
  it('no seniority token in the title ⇒ neutral 50', () => {
    expect(experienceLevelScore('backend engineer', emptySeeker)).toBe(50);
  });

  it('senior title vs a junior applicant ⇒ distant 20', () => {
    const junior: AtsSeekerInput = {
      ...emptySeeker,
      roleProfiles: [{ experienceLevel: 'fresher' }],
    };
    expect(experienceLevelScore('senior backend engineer', junior)).toBe(20);
  });

  it('senior title vs a senior applicant ⇒ exact 100', () => {
    const senior: AtsSeekerInput = {
      ...emptySeeker,
      roleProfiles: [{ experienceLevel: '6-10' }],
    };
    expect(experienceLevelScore('senior backend engineer', senior)).toBe(100);
  });

  it('senior title vs a mid applicant ⇒ adjacent 60', () => {
    const mid: AtsSeekerInput = {
      ...emptySeeker,
      roleProfiles: [{ experienceLevel: '3-5' }],
    };
    expect(experienceLevelScore('senior backend engineer', mid)).toBe(60);
  });

  it('title has a band but the applicant has none ⇒ neutral 50', () => {
    expect(experienceLevelScore('senior backend engineer', emptySeeker)).toBe(50);
  });
});
