import {
  DRIBBBLE_OWNERSHIP_WEIGHTS,
  GDRIVE_OWNERSHIP_WEIGHTS,
  GITHUB_OWNERSHIP_WEIGHTS,
  MEDIUM_OWNERSHIP_WEIGHTS,
  matchOwnership,
  nameTokens,
  PDF_OWNERSHIP_WEIGHTS,
  sharesLink,
  tokenSetRatio,
  DribbbleOwnershipEvidence,
  GdriveOwnershipEvidence,
  GithubOwnershipEvidence,
  MediumOwnershipEvidence,
  PdfOwnershipEvidence,
} from './ownership';
import { OWNERSHIP_CAP } from './constants';

const user = { name: 'Harsh Jha', email: 'harsh@example.com' };

function githubEvidence(overrides: Partial<GithubOwnershipEvidence> = {}): GithubOwnershipEvidence {
  return {
    kind: 'github',
    ownerDisplayName: null,
    ownerPublicEmail: null,
    commitAuthors: [],
    commitCountSampled: 0,
    ...overrides,
  };
}

function pdfEvidence(overrides: Partial<PdfOwnershipEvidence> = {}): PdfOwnershipEvidence {
  return { kind: 'pdf', metaAuthor: null, extractedAuthors: [], ...overrides };
}

describe('nameTokens / tokenSetRatio', () => {
  it('normalizes case, punctuation and diacritics', () => {
    expect(nameTokens('José-María  van der Berg')).toEqual([
      'jose',
      'maria',
      'van',
      'der',
      'berg',
    ]);
  });

  it('subset match scores 1.0 (nickname vs legal name — Appendix B)', () => {
    expect(tokenSetRatio('Harsh', 'Harsh Jha')).toBe(1);
  });

  it('disjoint names score 0', () => {
    expect(tokenSetRatio('Harsh Jha', 'Someone Else')).toBe(0);
  });

  it('empty inputs score 0', () => {
    expect(tokenSetRatio('', 'Harsh')).toBe(0);
    expect(tokenSetRatio(null, 'Harsh')).toBe(0);
  });
});

describe('matchOwnership — github', () => {
  it('perfect heuristics hit the cap exactly (golden cap proof)', () => {
    const result = matchOwnership(
      user,
      githubEvidence({
        commitAuthors: [{ name: 'Harsh Jha', email: 'harsh@example.com', commits: 90 }],
        commitCountSampled: 100,
      }),
    );
    expect(result.score).toBe(OWNERSHIP_CAP);
    expect(result.matched).toEqual(['author_email', 'author_name', 'majority_committer']);
    expect(result.unmatched).toEqual([]);
  });

  it('email match alone scores the email weight', () => {
    const result = matchOwnership(
      user,
      githubEvidence({
        commitAuthors: [{ name: 'ghost', email: 'harsh@example.com', commits: 1 }],
        commitCountSampled: 100,
      }),
    );
    expect(result.score).toBe(GITHUB_OWNERSHIP_WEIGHTS.emailMatch);
    expect(result.matched).toEqual(['author_email']);
    expect(result.unmatched).toEqual(['author_name', 'majority_committer']);
  });

  it('owner public email counts toward the email arm', () => {
    const result = matchOwnership(
      user,
      githubEvidence({ ownerPublicEmail: 'HARSH@example.com' }),
    );
    expect(result.matched).toContain('author_email');
  });

  it('owner display name counts toward the name arm', () => {
    const result = matchOwnership(user, githubEvidence({ ownerDisplayName: 'Harsh Jha' }));
    expect(result.score).toBe(GITHUB_OWNERSHIP_WEIGHTS.nameMatch);
    expect(result.matched).toEqual(['author_name']);
  });

  it('majority requires ≥50% of sampled commits by the matched author', () => {
    const belowHalf = matchOwnership(
      user,
      githubEvidence({
        commitAuthors: [{ name: 'Harsh Jha', email: 'harsh@example.com', commits: 49 }],
        commitCountSampled: 100,
      }),
    );
    expect(belowHalf.matched).not.toContain('majority_committer');

    const atHalf = matchOwnership(
      user,
      githubEvidence({
        commitAuthors: [{ name: 'Harsh Jha', email: 'harsh@example.com', commits: 50 }],
        commitCountSampled: 100,
      }),
    );
    expect(atHalf.matched).toContain('majority_committer');
  });

  it('no evidence at all scores 0 with every arm unmatched', () => {
    const result = matchOwnership(user, githubEvidence());
    expect(result.score).toBe(0);
    expect(result.unmatched).toEqual(['author_email', 'author_name', 'majority_committer']);
  });

  it('a user with no email can still match by name', () => {
    const result = matchOwnership(
      { name: 'Harsh Jha', email: null },
      githubEvidence({
        commitAuthors: [{ name: 'Harsh Jha', email: 'x@y.com', commits: 60 }],
        commitCountSampled: 100,
      }),
    );
    expect(result.matched).toEqual(['author_name', 'majority_committer']);
  });
});

describe('matchOwnership — pdf', () => {
  it('metadata + byline both matched hits the cap', () => {
    const result = matchOwnership(
      user,
      pdfEvidence({ metaAuthor: 'Harsh Jha', extractedAuthors: ['Harsh Jha', 'Co Author'] }),
    );
    expect(result.score).toBe(OWNERSHIP_CAP);
    expect(result.matched).toEqual(['metadata_author', 'byline_author']);
  });

  it('metadata author alone scores its weight', () => {
    const result = matchOwnership(user, pdfEvidence({ metaAuthor: 'H. Jha' }));
    // 'h' token doesn't equal 'harsh' — initials don't match (deterministic rule).
    expect(result.score).toBe(0);

    const full = matchOwnership(user, pdfEvidence({ metaAuthor: 'Jha, Harsh' }));
    expect(full.score).toBe(PDF_OWNERSHIP_WEIGHTS.metadataAuthor);
  });

  it('byline alone scores its weight', () => {
    const result = matchOwnership(
      user,
      pdfEvidence({ extractedAuthors: ['Someone Else', 'Harsh Jha'] }),
    );
    expect(result.score).toBe(PDF_OWNERSHIP_WEIGHTS.bylineAuthor);
    expect(result.unmatched).toEqual(['metadata_author']);
  });
});

describe('matchOwnership — gdrive (Google Docs/Slides)', () => {
  function gdriveEvidence(
    overrides: Partial<GdriveOwnershipEvidence> = {},
  ): GdriveOwnershipEvidence {
    return {
      kind: 'gdrive',
      ownerDisplayName: null,
      ownerEmail: null,
      extractedAuthors: [],
      ...overrides,
    };
  }

  it('owner email + name + byline hits the cap', () => {
    const result = matchOwnership(
      user,
      gdriveEvidence({
        ownerDisplayName: 'Harsh Jha',
        ownerEmail: 'HARSH@example.com', // case-insensitive
        extractedAuthors: ['Harsh Jha'],
      }),
    );
    expect(result.score).toBe(OWNERSHIP_CAP);
    expect(result.matched).toEqual(['drive_owner_email', 'drive_owner_name', 'byline_author']);
  });

  it('owner name alone (email not public) scores its weight', () => {
    const result = matchOwnership(user, gdriveEvidence({ ownerDisplayName: 'Jha Harsh' }));
    expect(result.score).toBe(GDRIVE_OWNERSHIP_WEIGHTS.ownerName);
    expect(result.unmatched).toContain('drive_owner_email');
  });

  it('no API key (drive metadata absent) → byline-only tier', () => {
    const result = matchOwnership(
      user,
      gdriveEvidence({ extractedAuthors: ['Harsh Jha'] }),
    );
    expect(result.score).toBe(GDRIVE_OWNERSHIP_WEIGHTS.bylineAuthor);
  });

  it('someone else\'s doc scores zero', () => {
    const result = matchOwnership(
      user,
      gdriveEvidence({ ownerDisplayName: 'Other Person', ownerEmail: 'other@x.com' }),
    );
    expect(result.score).toBe(0);
    expect(result.matched).toEqual([]);
  });
});

// ---- Medium (Research.md §Medium C2) ---------------------------------------

describe('matchOwnership — medium', () => {
  function mediumEvidence(
    overrides: Partial<MediumOwnershipEvidence> = {},
  ): MediumOwnershipEvidence {
    return {
      kind: 'medium',
      authorName: null,
      authorHandle: null,
      hatchUsername: 'harshjha',
      outboundLinks: [],
      claimedLinks: [],
      extractedAuthors: [],
      ...overrides,
    };
  }

  // Research §J puts the realistic no-challenge ceiling at ~0.4–0.5; the three
  // implementable arms are weighted to land exactly at 0.45, leaving headroom
  // under OWNERSHIP_CAP for a future challenge-token arm.
  const ALL_ARMS =
    MEDIUM_OWNERSHIP_WEIGHTS.authorName +
    MEDIUM_OWNERSHIP_WEIGHTS.authorHandle +
    MEDIUM_OWNERSHIP_WEIGHTS.crossLinks;

  it('every arm matching lands at the research ceiling, below the cap', () => {
    const result = matchOwnership(
      user,
      mediumEvidence({
        authorName: 'Harsh Jha',
        authorHandle: 'harshjha',
        outboundLinks: ['https://github.com/harshjha/ingest/tree/main'],
        claimedLinks: ['https://github.com/harshjha/ingest'],
      }),
    );
    expect(result.score).toBe(0.45); // matchMedium rounds; the raw sum has float drift
    expect(ALL_ARMS).toBeCloseTo(0.45, 10);
    expect(result.score).toBeLessThan(OWNERSHIP_CAP);
    expect(result.matched).toEqual([
      'medium_author_name',
      'medium_author_handle',
      'medium_cross_links',
    ]);
  });

  it('an in-body byline substitutes for a missing platform byline', () => {
    const result = matchOwnership(
      user,
      mediumEvidence({ authorName: null, extractedAuthors: ['By Harsh Jha'] }),
    );
    expect(result.matched).toContain('medium_author_name');
    expect(result.score).toBe(MEDIUM_OWNERSHIP_WEIGHTS.authorName);
  });

  it('a separator-styled handle still matches the profile name', () => {
    const result = matchOwnership(
      user,
      mediumEvidence({ authorHandle: 'harsh-jha', hatchUsername: 'someone-else' }),
    );
    expect(result.matched).toContain('medium_author_handle');
  });

  it('a reposter with the right name but no corroborating link scores only the name arms', () => {
    const result = matchOwnership(
      user,
      mediumEvidence({
        authorName: 'Harsh Jha',
        authorHandle: 'harshjha',
        outboundLinks: ['https://someone-else.dev/project'],
        claimedLinks: ['https://github.com/harshjha/ingest'],
      }),
    );
    expect(result.unmatched).toContain('medium_cross_links');
    expect(result.score).toBe(
      MEDIUM_OWNERSHIP_WEIGHTS.authorName + MEDIUM_OWNERSHIP_WEIGHTS.authorHandle,
    );
  });

  it("someone else's article scores zero", () => {
    const result = matchOwnership(
      user,
      mediumEvidence({ authorName: 'Other Person', authorHandle: 'otherperson' }),
    );
    expect(result.score).toBe(0);
    expect(result.matched).toEqual([]);
  });
});

describe('matchOwnership — dribbble', () => {
  function dribbbleEvidence(
    overrides: Partial<DribbbleOwnershipEvidence> = {},
  ): DribbbleOwnershipEvidence {
    return {
      kind: 'dribbble',
      displayName: null,
      username: null,
      hatchUsername: 'harshjha',
      shotListedOnProfile: false,
      extractedAuthors: [],
      ...overrides,
    };
  }

  // Research §J caps Dribbble at ~0.3–0.4 without a challenge token; the three
  // buildable arms land at 0.45 because `shotOnProfile` is stronger evidence
  // than the byline the research assumed we'd be reading.
  const ALL_ARMS =
    DRIBBBLE_OWNERSHIP_WEIGHTS.shotOnProfile +
    DRIBBBLE_OWNERSHIP_WEIGHTS.displayName +
    DRIBBBLE_OWNERSHIP_WEIGHTS.username;

  it('every arm matching lands at the research ceiling, below the cap', () => {
    const result = matchOwnership(
      user,
      dribbbleEvidence({
        displayName: 'Harsh Jha',
        username: 'harshjha',
        shotListedOnProfile: true,
      }),
    );
    expect(result.score).toBe(0.45);
    expect(ALL_ARMS).toBeCloseTo(0.45, 10);
    expect(result.score).toBeLessThan(OWNERSHIP_CAP);
    expect(result.matched).toEqual([
      'dribbble_shot_on_profile',
      'dribbble_author_name',
      'dribbble_author_username',
    ]);
  });

  it('the shot-on-profile arm is the single heaviest signal', () => {
    // It is the only arm an impostor cannot satisfy by renaming their account,
    // so it must outweigh both identity arms individually.
    expect(DRIBBBLE_OWNERSHIP_WEIGHTS.shotOnProfile).toBeGreaterThan(
      DRIBBBLE_OWNERSHIP_WEIGHTS.displayName,
    );
    expect(DRIBBBLE_OWNERSHIP_WEIGHTS.shotOnProfile).toBeGreaterThan(
      DRIBBBLE_OWNERSHIP_WEIGHTS.username,
    );
  });

  it('pasting a stranger’s shot URL under your own profile earns nothing for it', () => {
    const result = matchOwnership(
      user,
      dribbbleEvidence({
        displayName: 'Harsh Jha',
        username: 'harshjha',
        shotListedOnProfile: false,
      }),
    );
    expect(result.unmatched).toContain('dribbble_shot_on_profile');
    expect(result.score).toBe(
      DRIBBBLE_OWNERSHIP_WEIGHTS.displayName + DRIBBBLE_OWNERSHIP_WEIGHTS.username,
    );
  });

  it('a studio profile name still matches via an in-page byline', () => {
    const result = matchOwnership(
      user,
      dribbbleEvidence({
        displayName: 'Pixel Forge Studio',
        extractedAuthors: ['Design by Harsh Jha'],
      }),
    );
    expect(result.matched).toContain('dribbble_author_name');
  });

  it('a separator-styled handle still matches the profile name', () => {
    const result = matchOwnership(
      user,
      dribbbleEvidence({ username: 'harsh-jha', hatchUsername: 'someone-else' }),
    );
    expect(result.matched).toContain('dribbble_author_username');
  });

  it('the shot being on the profile alone is not enough to identify the person', () => {
    // Anyone can link their own Dribbble account; without a name or handle
    // match there is nothing tying that account to this Hatch user.
    const result = matchOwnership(user, dribbbleEvidence({ shotListedOnProfile: true }));
    expect(result.score).toBe(DRIBBBLE_OWNERSHIP_WEIGHTS.shotOnProfile);
    expect(result.unmatched).toEqual(['dribbble_author_name', 'dribbble_author_username']);
  });

  it("someone else's shot on someone else's profile scores zero", () => {
    const result = matchOwnership(
      user,
      dribbbleEvidence({ displayName: 'Other Person', username: 'otherperson' }),
    );
    expect(result.score).toBe(0);
    expect(result.matched).toEqual([]);
  });
});

describe('sharesLink', () => {
  it('matches on host + first two path segments, ignoring deeper paths and www', () => {
    expect(
      sharesLink(
        ['https://www.github.com/harshjha/ingest/blob/main/README.md'],
        ['https://github.com/harshjha/ingest'],
      ),
    ).toBe(true);
  });

  it('does not match a different repo on the same host', () => {
    expect(
      sharesLink(['https://github.com/someone/other'], ['https://github.com/harshjha/ingest']),
    ).toBe(false);
  });

  it('ignores unparseable links instead of throwing', () => {
    expect(sharesLink(['not a url', ''], ['https://github.com/harshjha/ingest'])).toBe(false);
  });
});
