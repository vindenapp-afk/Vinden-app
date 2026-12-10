/**
 * Vinden V1 (§0-16) — pure signal-code → actionable-copy mapping. Owner-only:
 * shown when a completed report lands below VERIFIED_THRESHOLD, so "not
 * verified" is actionable instead of a silently-displayed low number.
 * Pattern-matches the report's own stable signal CODES (never prose).
 */
import { Signal } from './scoring';

/** Ordered: biggest levers first — the list renders as a checklist. */
const SUGGESTION_COPY: [string, string][] = [
  [
    'github_account_not_author',
    'Your connected GitHub account is not linked to the commits. Add the email you commit with to your GitHub account (Settings > Emails), or submit a repository you wrote.',
  ],
  ['repository_is_fork', 'Forks are not verified. Submit the original repository you wrote.'],
  [
    'author_email_not_matched',
    'Add a public email to your GitHub profile (or commit using the email on your Hatch account): an email match adds +0.15 to the ownership score.',
  ],
  [
    'author_name_not_matched',
    'Set your GitHub display name (or your commit author name) to match your Hatch profile name.',
  ],
  [
    'repository_archived',
    'Archived repositories score lower — verify an actively maintained project if you have one.',
  ],
  [
    'commits_clustered',
    'A natural commit history over time scores higher than an imported or squashed one.',
  ],
  [
    'low_message_diversity',
    'Descriptive, varied commit messages score higher than repeated "wip"/"update" messages.',
  ],
  [
    'few_commits',
    'A longer commit history helps — if this repo was imported, push its full history.',
  ],
  [
    'commit_history_unavailable',
    'Commit history could not be read — make sure the repository clones publicly and is not oversized.',
  ],
  ['no_commits', 'The repository has no commits — push your work before verifying.'],
  ['no_readme', 'Add a README describing what the project does and how it works.'],
  ['no_license', 'Add a license file to the repository.'],
  [
    'byline_not_matched',
    'Include your name in the document byline so authorship can be matched.',
  ],
  [
    'no_metadata_dates',
    'Export the PDF with document metadata intact — creation/modification dates strengthen the timeline signal.',
  ],
  [
    'short_document',
    'Longer, structured documents score higher — consider including your full report.',
  ],
  [
    'no_abstract',
    'Add an abstract summarizing the work.',
  ],
  [
    'no_references',
    'Add a references/bibliography section.',
  ],
  [
    'no_methodology',
    'Describe your methodology — it is a strong completeness and rigor signal.',
  ],
  // Medium (Research.md §Medium). Ownership on Medium is name/handle/link only,
  // so the levers are about making the author trail legible.
  [
    'medium_author_name_not_matched',
    'Set your Medium display name to match your Hatch profile name — the byline is the biggest Medium ownership lever.',
  ],
  [
    'medium_author_handle_not_matched',
    'Use the same handle on Medium as your Hatch username so the two profiles line up.',
  ],
  [
    'medium_cross_links_not_matched',
    'Link the project from inside the article (its repo, demo, or doc) and attach that same link to this work — matching links on both sides is what separates an author from a reposter.',
  ],
  [
    'medium_paywalled',
    'Member-only stories only expose a short preview publicly. Unlock the story (or verify a public one) so the full article can be read.',
  ],
  [
    'medium_degraded_channel',
    'Medium rate-limited us, so this report used a thinner data source. Re-verifying in a few minutes usually recovers the full metadata.',
  ],
  ['medium_no_tags', 'Add topic tags to the story — they are the strongest topic evidence Medium exposes.'],
  ['medium_short', 'Longer, structured articles score higher — consider expanding the piece.'],
  [
    'medium_no_dates',
    'No publication timestamps could be read for this post — re-verify once Medium serves its full metadata again.',
  ],
  // Dribbble (Research.md §Dribbble). Ownership hinges on the shot actually
  // being on the profile you linked, so most levers point at that pairing.
  [
    'dribbble_shot_not_on_profile',
    'That shot is not published on the Dribbble profile you linked. Link the profile that actually owns the shot — a shot can only be verified from its own account.',
  ],
  [
    'dribbble_shot_not_found_in_scan',
    'We only scan the most recent shots on a profile. Re-post or feature this shot, or link a profile where it appears sooner, so we can confirm it is yours.',
  ],
  [
    'dribbble_shot_on_profile_not_matched',
    'Check the Dribbble profile link — the shot has to live on the profile you gave us for us to tie it to you.',
  ],
  [
    'dribbble_author_name_not_matched',
    'Set your Dribbble display name to match your Hatch profile name — with shot pages unreadable, the profile name is the main identity signal.',
  ],
  [
    'dribbble_author_username_not_matched',
    'Use the same handle on Dribbble as your Hatch username so the two profiles line up.',
  ],
  [
    'dribbble_no_tags',
    'Tag the shot on Dribbble — tags are the main topic evidence a visual piece carries.',
  ],
  [
    'dribbble_no_shot_text',
    'Add a description and tags to the shot on Dribbble — without them there is almost nothing to read about the work.',
  ],
  [
    'dribbble_thin_writeup',
    'Write up the shot: the problem, your process, and the outcome. Case-study context is what separates a mockup from a project.',
  ],
  [
    'dribbble_sparse_profile',
    'A profile with a fuller body of work scores higher — publish more of your shots to Dribbble.',
  ],
  [
    'dribbble_shot_page_blocked',
    'Dribbble blocks automated reads of shot pages, so this report used your profile listing. Nothing to fix on your side.',
  ],
];

/**
 * Maps the report's weakSignals + concerns codes to a deduped, ordered list of
 * actionable suggestions. Codes with no mapping (e.g. the always-present
 * `ownership_heuristic` cap note) yield nothing.
 */
export function buildImprovementSuggestions(
  weakSignals: Signal[],
  concerns: Signal[],
): string[] {
  const codes = new Set([...weakSignals, ...concerns].map((s) => s.code));
  const out: string[] = [];
  for (const [code, copy] of SUGGESTION_COPY) {
    if (codes.has(code)) out.push(copy);
  }
  return out;
}
