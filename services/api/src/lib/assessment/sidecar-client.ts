import { DomainException } from '../../common/exceptions/domain.exception';
import { classifySidecarFailure } from '../verification/sidecar-failures';

const TIMEOUT_MS = 45_000;

/**
 * Synchronous call to the AI sidecar for the interview. Any failure becomes a
 * 503 `interview_unavailable` carrying the classified reason; the caller has
 * already released the budget reservation, and the client simply retries.
 */
export async function callInterviewSidecar<T>(
  baseUrl: string,
  token: string,
  path: string,
  body: unknown,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Service-Token': token },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw unavailable('sidecar_unavailable');
  }
  if (!res.ok) {
    const json = await res.json().catch(() => null);
    const reason =
      (json && typeof json.reason === 'string' && json.reason) ||
      classifySidecarFailure(res.status, json, res.headers.get('retry-after')).reason;
    throw unavailable(reason);
  }
  return (await res.json()) as T;
}

function unavailable(reason: string) {
  return new DomainException(
    'interview_unavailable',
    'The interview service is not responding right now. Your answers are saved; try again in a moment.',
    503,
    { reason },
  );
}
