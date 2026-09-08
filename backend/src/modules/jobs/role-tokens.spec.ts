import { roleTokens } from './discovery.service';

/**
 * The role preference is a HARD filter on the job feed, so this tokenizer
 * decides whether a user sees anything at all. It exists because whole-phrase
 * `role_title ILIKE '%Backend Developer%'` returned zero rows for a real user
 * whose target role said "Developer" while every posting said "Engineer" —
 * one word of vocabulary drift emptied the feed.
 */
describe('roleTokens', () => {
  it('splits a title into significant tokens', () => {
    expect(roleTokens('Backend Developer')).toEqual(['backend', 'developer']);
  });

  it('bridges developer/engineer drift via the shared discipline token', () => {
    // The regression this was written for: these must share a token.
    const wanted = roleTokens('Backend Developer');
    expect(wanted.some((t) => 'backend engineer'.includes(t))).toBe(true);
  });

  it('drops seniority words that carry no discipline signal', () => {
    // Otherwise "Senior X" matches every other "Senior …" posting.
    expect(roleTokens('Senior Staff Backend Engineer')).toEqual(['backend', 'engineer']);
    expect(roleTokens('Lead Product Designer')).toEqual(['product', 'designer']);
  });

  it('keeps symbol-bearing tech tokens intact', () => {
    expect(roleTokens('C# Developer')).toContain('c#');
    expect(roleTokens('Node.js Engineer')).toContain('node.js');
  });

  it('falls back to the raw tokens when stripping would leave nothing', () => {
    // role = "Lead" is all stopwords; an empty token list would widen the
    // filter to every job, which is worse than matching literally.
    expect(roleTokens('Lead')).toEqual(['lead']);
    expect(roleTokens('Intern')).toEqual(['intern']);
  });

  it('dedupes and lowercases', () => {
    expect(roleTokens('Backend backend BACKEND')).toEqual(['backend']);
  });

  it('drops single characters and punctuation noise', () => {
    expect(roleTokens('R&D / Engineer -')).toEqual(['engineer']);
  });

  it('returns nothing for a role with no usable characters', () => {
    // The caller skips the filter entirely rather than matching on '%%'.
    expect(roleTokens('   ')).toEqual([]);
    expect(roleTokens('!!!')).toEqual([]);
  });
});
