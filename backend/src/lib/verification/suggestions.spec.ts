import { buildImprovementSuggestions } from './suggestions';
import { Signal } from './scoring';

const sig = (code: string): Signal => ({ code, message: code });

describe('buildImprovementSuggestions (§0-16)', () => {
  it('maps weak-signal codes to actionable copy, biggest lever first', () => {
    const out = buildImprovementSuggestions(
      [sig('no_readme'), sig('author_email_not_matched')],
      [],
    );
    expect(out).toHaveLength(2);
    expect(out[0]).toMatch(/public email/i); // email lever ordered first
    expect(out[1]).toMatch(/README/);
  });

  it('includes concern codes (fork, clustered)', () => {
    const out = buildImprovementSuggestions([], [sig('repository_is_fork'), sig('commits_clustered')]);
    expect(out[0]).toMatch(/fork/i);
    expect(out[1]).toMatch(/natural commit history/i);
  });

  it('unmapped codes (the cap explainer) yield nothing', () => {
    expect(buildImprovementSuggestions([sig('ownership_heuristic')], [])).toEqual([]);
  });

  it('dedupes repeated codes', () => {
    const out = buildImprovementSuggestions([sig('no_readme'), sig('no_readme')], []);
    expect(out).toHaveLength(1);
  });
});
