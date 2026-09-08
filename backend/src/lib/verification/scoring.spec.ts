import {
  detectBurst,
  DribbbleVerifyPayload,
  GithubVerifyPayload,
  MAX_CONFIDENCE,
  MediumVerifyPayload,
  PdfVerifyPayload,
  Signal,
  scoreDribbble,
  scoreGithub,
  scoreMedium,
  scorePdf,
  VERIFICATION_WEIGHTS,
  WORK_SCORE_WEIGHTS,
} from './scoring';
import { OwnershipResult } from './ownership';
import { OWNERSHIP_CAP, VERIFIED_THRESHOLD } from './constants';

const codes = (signals: Signal[]): string[] => signals.map((s) => s.code);

const NOW = new Date('2026-07-01T00:00:00Z');

const fullOwnership: OwnershipResult = {
  score: OWNERSHIP_CAP,
  matched: ['author_email', 'author_name', 'majority_committer'],
  unmatched: [],
};

const noOwnership: OwnershipResult = {
  score: 0,
  matched: [],
  unmatched: ['author_email', 'author_name', 'majority_committer'],
};

/** 40 commits, distinct first-words, spread over 2026-01..2026-05. */
function naturalCommitLog() {
  return Array.from({ length: 40 }, (_, i) => ({
    date: new Date(Date.UTC(2026, i % 5, (i % 27) + 1, i % 24)).toISOString(),
    message: `change${i}: distinct commit number ${i}`,
  }));
}

function githubPayload(
  overrides: { source?: Record<string, unknown> } & Record<string, unknown> = {},
): GithubVerifyPayload {
  const { source: sourceOverrides, ...rest } = overrides;
  return {
    source: {
      exists: true,
      is_fork: false,
      archived: false,
      created_at: '2025-11-01T00:00:00Z',
      pushed_at: '2026-06-20T00:00:00Z',
      stars: 12,
      homepage: 'https://demo.example.com',
      license: 'MIT',
      default_branch: 'main',
      owner: { display_name: 'Harsh', public_email: null },
      readme_present: true,
      manifests: ['package.json'],
      languages: { TypeScript: 91234 },
      commit_count_sampled: 40,
      commit_authors: [{ name: 'Harsh', email: 'h@x.com', commits: 40 }],
      commit_log: naturalCommitLog(),
      clone_ok: true,
      ...sourceOverrides,
    },
    classification: { category: 'Software Project', confidence: 0.93 },
    complexity: { level: 'intermediate', reasons: ['multi-service'] },
    detected_technologies: ['React', 'NestJS'],
    ...rest,
  } as GithubVerifyPayload;
}

function pdfPayload(overrides: Record<string, unknown> = {}): PdfVerifyPayload {
  return {
    meta: {
      author: 'Harsh Jha',
      title: 'A Study',
      created: '2026-01-01T00:00:00',
      modified: '2026-02-15T00:00:00',
      page_count: 12,
      ...(overrides.meta as object),
    },
    text_signals: {
      char_count: 24_000,
      has_abstract: true,
      has_references: true,
      has_methodology: true,
      has_conclusion: true,
      ...(overrides.text_signals as object),
    },
    extracted_authors: ['Harsh Jha'],
    classification: { category: 'Research Report', confidence: 0.9 },
    complexity: { level: 'advanced', reasons: [] },
    detected_topics: ['machine learning'],
    ...overrides,
  } as PdfVerifyPayload;
}

describe('weight tables', () => {
  it('verification weights sum to 1', () => {
    const sum =
      VERIFICATION_WEIGHTS.source + VERIFICATION_WEIGHTS.ownership + VERIFICATION_WEIGHTS.activity;
    expect(sum).toBeCloseTo(1);
  });

  it('work-score weights sum to 1', () => {
    expect(WORK_SCORE_WEIGHTS.complexity + WORK_SCORE_WEIGHTS.completeness).toBeCloseTo(1);
  });
});

describe('scoreGithub — golden fixtures', () => {
  it('cap proof: perfect heuristics = MAX_CONFIDENCE exactly', () => {
    const result = scoreGithub(githubPayload(), fullOwnership, NOW);
    // source=1.0 (exists+not-fork+not-archived+license), activity=1.0
    // (40 distinct commits over months), ownership=0.6 → 84.
    expect(result.scoreComponents.source).toBe(1);
    expect(result.scoreComponents.activity).toBe(1);
    expect(result.confidence).toBe(MAX_CONFIDENCE);
  });

  it('perfect intermediate repo work score: 0.55·70 + 0.45·100 = 84', () => {
    const result = scoreGithub(githubPayload(), fullOwnership, NOW);
    expect(result.scoreComponents.completeness).toBe(100);
    expect(result.workScore).toBe(84);
  });

  it('always carries the ownership_heuristic cap explainer (§0-2)', () => {
    const result = scoreGithub(githubPayload(), fullOwnership, NOW);
    expect(result.weakSignals.map((s) => s.code)).toContain('ownership_heuristic');
  });

  it('fork + archived → concerns + source/completeness penalty, never auto-fail', () => {
    const result = scoreGithub(
      githubPayload({ source: { is_fork: true, archived: true } }),
      noOwnership,
      NOW,
    );
    expect(result.concerns.map((c) => c.code)).toEqual([
      'repository_is_fork',
      'repository_archived',
    ]);
    expect(result.scoreComponents.source).toBe(0.7); // 0.6 + license/readme only
    expect(result.scoreComponents.completeness).toBe(75); // loses the not-fork quarter
  });

  it('clustered burst → commits_clustered concern + timeline crushed', () => {
    const burstLog = Array.from({ length: 40 }, (_, i) => ({
      date: new Date(Date.UTC(2026, 3, 1, 9, i)).toISOString(), // all inside 1 hour
      message: `change${i}: distinct`,
    }));
    const result = scoreGithub(
      githubPayload({ source: { commit_log: burstLog } }),
      noOwnership,
      NOW,
    );
    expect(result.concerns.map((c) => c.code)).toContain('commits_clustered');
    // process still ok (diverse messages) but timeline = 0.15.
    expect(result.scoreComponents.activity).toBeLessThan(0.6);
  });

  it('wip-spam messages → low_message_diversity weak signal', () => {
    const spamLog = Array.from({ length: 40 }, (_, i) => ({
      date: new Date(Date.UTC(2026, i % 5, (i % 27) + 1)).toISOString(),
      message: i % 2 === 0 ? 'wip' : 'update',
    }));
    const result = scoreGithub(
      githubPayload({ source: { commit_log: spamLog } }),
      noOwnership,
      NOW,
    );
    expect(result.weakSignals.map((s) => s.code)).toContain('low_message_diversity');
  });

  it('clone fallback → commit_history_unavailable + flat low activity', () => {
    const result = scoreGithub(
      githubPayload({
        source: { clone_ok: false, commit_log: [], commit_authors: [], commit_count_sampled: 0 },
      }),
      noOwnership,
      NOW,
    );
    expect(result.weakSignals.map((s) => s.code)).toContain('commit_history_unavailable');
    expect(result.scoreComponents.activity).toBe(0.15);
  });

  it('empty repo (0 commits) → low confidence, no crash', () => {
    const result = scoreGithub(
      githubPayload({
        source: {
          commit_log: [],
          commit_authors: [],
          commit_count_sampled: 0,
          readme_present: false,
          license: null,
          homepage: null,
        },
      }),
      noOwnership,
      NOW,
    );
    expect(result.weakSignals.map((s) => s.code)).toContain('no_commits');
    expect(result.scoreComponents.activity).toBe(0);
    expect(result.confidence).toBeLessThan(40);
  });

  it('ownership matched arms surface as strong signals', () => {
    const result = scoreGithub(githubPayload(), fullOwnership, NOW);
    const codes = result.strongSignals.map((s) => s.code);
    expect(codes).toEqual(
      expect.arrayContaining(['email_matched', 'name_matched', 'majority_committer']),
    );
  });

  it('signals carry stable {code, message} shapes (§0-16)', () => {
    const result = scoreGithub(githubPayload(), noOwnership, NOW);
    for (const s of [...result.strongSignals, ...result.weakSignals, ...result.concerns]) {
      expect(typeof s.code).toBe('string');
      expect(typeof s.message).toBe('string');
      expect(s.code).toMatch(/^[a-z0-9_]+$/);
    }
  });
});

describe('scorePdf — golden fixtures', () => {
  it('perfect research paper: source=1, activity=1, capped confidence', () => {
    const result = scorePdf(pdfPayload(), {
      score: OWNERSHIP_CAP,
      matched: ['metadata_author', 'byline_author'],
      unmatched: [],
    });
    expect(result.scoreComponents.source).toBe(1);
    expect(result.scoreComponents.activity).toBe(1);
    expect(result.confidence).toBe(MAX_CONFIDENCE);
    // advanced complexity + full completeness: 0.55·90 + 0.45·100 = 94.5 → 95
    expect(result.workScore).toBe(95);
  });

  it('scanned-ish minimal doc: weak signals for missing structure', () => {
    const result = scorePdf(
      pdfPayload({
        meta: { author: null, created: null, modified: null, page_count: 2 },
        text_signals: {
          char_count: 500,
          has_abstract: false,
          has_references: false,
          has_methodology: false,
          has_conclusion: false,
        },
        complexity: { level: 'basic', reasons: [] },
      }),
      noOwnership,
    );
    const codes = result.weakSignals.map((s) => s.code);
    expect(codes).toEqual(
      expect.arrayContaining(['no_metadata_dates', 'short_document', 'no_abstract']),
    );
    expect(result.scoreComponents.completeness).toBe(0);
    expect(result.workScore).toBe(Math.round(0.55 * 45));
  });

  it('same-day created/modified → no_revision_gap weak signal', () => {
    const result = scorePdf(
      pdfPayload({
        meta: {
          created: '2026-01-01T10:00:00',
          modified: '2026-01-01T10:05:00',
          page_count: 12,
          author: null,
        },
      }),
      noOwnership,
    );
    expect(result.weakSignals.map((s) => s.code)).toContain('no_revision_gap');
  });
});

describe('detectBurst', () => {
  const hour = (m: number) => Date.UTC(2026, 0, 1, 9, m);

  it('flags >80% within one hour', () => {
    const times = Array.from({ length: 10 }, (_, i) => hour(i * 5)).sort((a, b) => a - b);
    expect(detectBurst(times, 10)).toBe(true);
  });

  it('does not flag a natural spread', () => {
    const times = Array.from({ length: 10 }, (_, i) => Date.UTC(2026, 0, i + 1)).sort(
      (a, b) => a - b,
    );
    expect(detectBurst(times, 10)).toBe(false);
  });

  it('needs a minimum sample size', () => {
    const times = [hour(0), hour(1), hour(2)];
    expect(detectBurst(times, 3)).toBe(false);
  });
});

// ---- Medium (Research.md §Medium E/F) --------------------------------------

describe('scoreMedium', () => {
  function mediumPayload(
    medium: Partial<MediumVerifyPayload['medium']> = {},
    rest: Partial<Omit<MediumVerifyPayload, 'medium'>> = {},
  ): MediumVerifyPayload {
    return {
      medium: {
        post_id: 'p1',
        title: 'Backpressure in Rust',
        subtitle: 'What a bounded channel taught me',
        author_name: 'Harsh Jha',
        author_handle: 'harshjha',
        author_url: 'https://medium.com/@harshjha',
        publication: null,
        created_at: '2026-07-01T00:00:00Z',
        updated_at: '2026-07-10T00:00:00Z',
        tags: ['Rust', 'Backend'],
        reading_time_minutes: 8,
        claps: 400,
        is_paywalled: false,
        word_count: 1600,
        outbound_links: [],
        channel: 'json',
        ...medium,
      },
      text_signals: {
        char_count: 9000,
        has_abstract: false,
        has_references: true,
        has_methodology: false,
        has_conclusion: true,
      },
      extracted_authors: ['Harsh Jha'],
      classification: { category: 'Technical Article', confidence: 0.9 },
      complexity: { level: 'advanced', reasons: [] },
      detected_topics: ['rust'],
      ...rest,
    };
  }

  const fullOwnership = { score: 0.45, matched: [], unmatched: [] };

  it('a substantial, tagged, revised article scores well', () => {
    const result = scoreMedium(mediumPayload(), fullOwnership);
    expect(result.confidence).toBeGreaterThan(60);
    expect(result.confidence).toBeLessThanOrEqual(MAX_CONFIDENCE);
    expect(codes(result.strongSignals)).toEqual(
      expect.arrayContaining(['medium_tags_present', 'medium_revised', 'medium_substantial']),
    );
    expect(result.workScore).toBeGreaterThan(60);
  });

  // A member-only story truncates to ~500 words. That is Medium's doing, not
  // the author's, so it must not be scored as "a short article".
  it('a paywalled story is a concern, and its length is not held against it', () => {
    const result = scoreMedium(
      mediumPayload({ is_paywalled: true, word_count: 420 }),
      fullOwnership,
    );
    expect(codes(result.concerns)).toContain('medium_paywalled');
    expect(codes(result.weakSignals)).not.toContain('medium_short');
    // …but the truncated body does cost the source sub-score.
    expect(result.scoreComponents.source).toBeLessThan(
      scoreMedium(mediumPayload(), fullOwnership).scoreComponents.source,
    );
  });

  it('a degraded fetch channel is disclosed as a weak signal', () => {
    const result = scoreMedium(mediumPayload({ channel: 'rss' }), fullOwnership);
    expect(codes(result.weakSignals)).toContain('medium_degraded_channel');
  });

  it('an untagged, unrevised stub scores poorly', () => {
    const result = scoreMedium(
      mediumPayload({
        tags: [],
        word_count: 120,
        subtitle: null,
        updated_at: '2026-07-01T00:00:00Z',
      }),
      { score: 0, matched: [], unmatched: [] },
    );
    expect(codes(result.weakSignals)).toEqual(
      expect.arrayContaining(['medium_no_tags', 'medium_short', 'medium_no_revision_gap']),
    );
    expect(result.confidence).toBeLessThan(VERIFIED_THRESHOLD);
  });

  it('a missing byline is a weak signal and costs source score', () => {
    const result = scoreMedium(
      mediumPayload({ author_name: null, author_handle: null }),
      fullOwnership,
    );
    expect(codes(result.weakSignals)).toContain('medium_no_byline');
  });

  it('unreadable timestamps degrade activity rather than crashing', () => {
    const result = scoreMedium(
      mediumPayload({ created_at: null, updated_at: null }),
      fullOwnership,
    );
    expect(codes(result.weakSignals)).toContain('medium_no_dates');
    expect(Number.isFinite(result.confidence)).toBe(true);
  });
});

describe('scoreDribbble', () => {
  function dribbblePayload(
    shot: Partial<DribbbleVerifyPayload['shot']> = {},
    profile: Partial<DribbbleVerifyPayload['profile']> = {},
    rest: Partial<Omit<DribbbleVerifyPayload, 'shot' | 'profile'>> = {},
  ): DribbbleVerifyPayload {
    return {
      shot: {
        id: '27582993',
        slug: 'Qonsul-Business-consulting-Website',
        url: 'https://dribbble.com/shots/27582993-Qonsul-Business-consulting-Website',
        title: 'Qonsul - Business consulting Website',
        description: null,
        tags: ['branding', 'consulting', 'ui', 'website'],
        published_at: null,
        listed_on_profile: true,
        channel: 'profile',
        ...shot,
      },
      profile: {
        username: 'nizamuddin',
        display_name: 'Nizam',
        profile_url: 'https://dribbble.com/nizamuddin',
        bio: 'Product designer working on fintech dashboards.',
        twitter_handle: '@nizam_designs',
        shots_seen: 24,
        pages_scanned: 1,
        reached_end: false,
        ...profile,
      },
      text_signals: {
        char_count: 400,
        has_abstract: false,
        has_references: false,
        has_methodology: false,
        has_conclusion: false,
      },
      extracted_authors: ['Nizam'],
      classification: { category: 'Design', confidence: 0.9 },
      complexity: { level: 'intermediate', reasons: [] },
      detected_topics: ['ui design'],
      ...rest,
    };
  }

  const fullOwnership = { score: 0.45, matched: [], unmatched: [] };

  it('a tagged shot on an established profile scores well', () => {
    const result = scoreDribbble(dribbblePayload(), fullOwnership);
    expect(codes(result.strongSignals)).toEqual(
      expect.arrayContaining([
        'dribbble_shot_on_profile',
        'dribbble_tags_present',
        'dribbble_established_profile',
      ]),
    );
    expect(result.confidence).toBeGreaterThan(VERIFIED_THRESHOLD);
    expect(result.confidence).toBeLessThanOrEqual(MAX_CONFIDENCE);
  });

  // The distinction that keeps honest designers out of trouble: a shot missing
  // from a fully-scanned portfolio is a denial; missing from a partial scan is
  // merely unproven.
  it('absent from a fully scanned portfolio is a concern, not a weak signal', () => {
    const result = scoreDribbble(
      dribbblePayload({ listed_on_profile: false }, { reached_end: true }),
      fullOwnership,
    );
    expect(codes(result.concerns)).toContain('dribbble_shot_not_on_profile');
    expect(codes(result.weakSignals)).not.toContain('dribbble_shot_not_found_in_scan');
  });

  it('absent from a partial scan is only a weak signal, never a concern', () => {
    const result = scoreDribbble(
      dribbblePayload({ listed_on_profile: false }, { reached_end: false }),
      fullOwnership,
    );
    expect(codes(result.weakSignals)).toContain('dribbble_shot_not_found_in_scan');
    expect(codes(result.concerns)).toEqual([]);
  });

  it('the shot page being blocked is disclosed but costs only the bonus', () => {
    const blocked = scoreDribbble(dribbblePayload(), fullOwnership);
    const readable = scoreDribbble(
      dribbblePayload({ channel: 'shot_page', description: 'A short caption.' }),
      fullOwnership,
    );
    expect(codes(blocked.weakSignals)).toContain('dribbble_shot_page_blocked');
    expect(readable.scoreComponents.source).toBeGreaterThan(blocked.scoreComponents.source);
  });

  // Dribbble is visual: a shot with no description is normal, not a failing.
  // Only criticise the writeup when we could actually read it.
  it('a missing writeup is not held against a shot whose page was blocked', () => {
    const result = scoreDribbble(dribbblePayload({ description: null }), fullOwnership);
    expect(codes(result.weakSignals)).not.toContain('dribbble_thin_writeup');
  });

  it('a missing writeup IS a weak signal once the shot page was readable', () => {
    const result = scoreDribbble(
      dribbblePayload({ channel: 'shot_page', description: '' }),
      fullOwnership,
    );
    expect(codes(result.weakSignals)).toContain('dribbble_thin_writeup');
  });

  it('a detailed case-study writeup lifts activity', () => {
    const thin = scoreDribbble(dribbblePayload({ channel: 'shot_page' }), fullOwnership);
    const detailed = scoreDribbble(
      dribbblePayload({ channel: 'shot_page', description: 'x'.repeat(600) }),
      fullOwnership,
    );
    expect(detailed.scoreComponents.activity).toBeGreaterThan(thin.scoreComponents.activity);
    expect(codes(detailed.strongSignals)).toContain('dribbble_detailed_writeup');
  });

  it('an untagged one-shot profile with no ownership match cannot publish', () => {
    const result = scoreDribbble(
      dribbblePayload({ tags: [], listed_on_profile: false }, { shots_seen: 1, reached_end: true }),
      { score: 0, matched: [], unmatched: [] },
    );
    expect(codes(result.weakSignals)).toEqual(
      expect.arrayContaining(['dribbble_no_tags', 'dribbble_no_shot_text', 'dribbble_sparse_profile']),
    );
    expect(result.confidence).toBeLessThan(VERIFIED_THRESHOLD);
  });
});
