import { DomainException } from '../../common/exceptions/domain.exception';

/** Typed errors the web client branches on (problem-details `type` ends with the code). */
export const githubErrors = {
  notConfigured: () =>
    new DomainException('github_not_configured', 'GitHub connection is not available yet.', 503),
  notConnected: () =>
    new DomainException('github_not_connected', 'Connect your GitHub account first.', 409),
  reconnect: () =>
    new DomainException(
      'github_reconnect_required',
      'Your GitHub connection expired or was revoked. Connect GitHub again.',
      409,
    ),
  stateInvalid: () =>
    new DomainException(
      'github_state_invalid',
      'This GitHub connection request expired or was already used. Connect again.',
      400,
    ),
  codeInvalid: () =>
    new DomainException(
      'github_code_invalid',
      'GitHub did not accept this sign-in. Connect again.',
      400,
    ),
  accountInUse: () =>
    new DomainException(
      'github_account_in_use',
      'This GitHub account is already connected to another Vinden account.',
      409,
    ),
  repoNotAccessible: () =>
    new DomainException(
      'github_repo_not_accessible',
      'Vinden cannot see this repository. Choose it in the GitHub app settings, then try again.',
      422,
    ),
  repoEmpty: () =>
    new DomainException(
      'github_repo_empty',
      'This repository has no commits on its default branch yet.',
      422,
    ),
  unavailable: () =>
    new DomainException(
      'github_unavailable',
      'GitHub is not responding right now. Try again in a few minutes.',
      503,
    ),
};
