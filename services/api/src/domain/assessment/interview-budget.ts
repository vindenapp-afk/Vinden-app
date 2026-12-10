/**
 * AI interview cost model (blueprint 4.1). All money is integer paise
 * (1200 = Rs 12). Prices are PLACEHOLDERS until real STT/LLM/TTS providers are
 * chosen and their pricing validated; the structure (reserve an upper-bound
 * estimate before each call, settle the actual after) is what enforces the cap.
 */
export type CallKind = 'stt' | 'llm' | 'tts';

/** Paise per billing unit: stt per second of audio, llm per token, tts per character. */
export const INTERVIEW_PRICES: Record<CallKind, Record<string, number>> = {
  stt: { 'fake-stt': 0.6 }, // ~Rs 0.36 per minute (placeholder)
  llm: { default: 0.002 }, // ~Rs 0.02 per 1k tokens (placeholder)
  tts: { 'fake-tts': 0.15 }, // ~Rs 1.5 per 1k characters (placeholder)
};
const FALLBACK_PRICE: Record<CallKind, number> = { stt: 0.6, llm: 0.002, tts: 0.15 };

/** Matches the sidecar's caps (app/interview/engine.py, schemas.py). */
export const MAX_QUESTION_CHARS = 400;
export const MAX_ANSWER_CHARS = 4000;
const WORDS_PER_SECOND = 2.5;
const CHARS_PER_TOKEN = 4;
/** System prompt + JSON framing + the model's answer, as an upper bound. */
const LLM_OVERHEAD_CHARS = 6000;
/** A typical answer, used to decide whether the NEXT answer could still be judged. */
const TYPICAL_ANSWER_WORDS = 150;

export function priceOf(kind: CallKind, provider: string, units: number): number {
  const rate =
    INTERVIEW_PRICES[kind][provider] ?? INTERVIEW_PRICES[kind].default ?? FALLBACK_PRICE[kind];
  return Math.ceil(Math.max(0, units) * rate);
}

export interface Estimate {
  stt?: number;
  llm?: number;
  tts?: number;
}
export const total = (e: Estimate) => (e.stt ?? 0) + (e.llm ?? 0) + (e.tts ?? 0);

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;
const sttSeconds = (wordCount: number) => Math.max(1, Math.ceil(wordCount / WORDS_PER_SECOND));
const llmTokens = (contextChars: number) =>
  Math.ceil((LLM_OVERHEAD_CHARS + contextChars) / CHARS_PER_TOKEN);

/** Opening question: one LLM call + speaking the question. */
export function estimateStart(contextChars: number): Estimate {
  return {
    llm: priceOf('llm', 'default', llmTokens(contextChars)),
    tts: priceOf('tts', 'fake-tts', MAX_QUESTION_CHARS),
  };
}

/** One answered turn: transcribe, evaluate (+ the next question), speak it. */
export function estimateTurn(answer: string, contextChars: number, withNext: boolean): Estimate {
  return {
    stt: priceOf('stt', 'fake-stt', sttSeconds(words(answer))),
    llm: priceOf('llm', 'default', llmTokens(contextChars + answer.length)),
    ...(withNext ? { tts: priceOf('tts', 'fake-tts', MAX_QUESTION_CHARS) } : {}),
  };
}

/** What judging a typical next answer would cost (no further question). */
export function estimateNextEvaluation(contextChars: number): number {
  return total({
    stt: priceOf('stt', 'fake-stt', sttSeconds(TYPICAL_ANSWER_WORDS)),
    llm: priceOf('llm', 'default', llmTokens(contextChars + TYPICAL_ANSWER_WORDS * 6)),
  });
}

export type TurnPlan =
  { kind: 'evaluate'; wantNext: boolean; estimate: Estimate } | { kind: 'exhausted' };

/**
 * Decide the next step for an answered turn. A next question is only asked
 * when, after this turn, the budget can still judge a typical answer to it;
 * otherwise this answer is judged and the interview ends. If even this answer
 * cannot be judged, the interview stops as budget_exhausted.
 */
export function planTurn(input: {
  budget: number;
  spent: number;
  reserved: number;
  answer: string;
  contextChars: number;
  isLast: boolean;
}): TurnPlan {
  const free = input.budget - input.spent - input.reserved;
  if (!input.isLast) {
    const withNext = estimateTurn(input.answer, input.contextChars, true);
    if (free - total(withNext) >= estimateNextEvaluation(input.contextChars + MAX_QUESTION_CHARS)) {
      return { kind: 'evaluate', wantNext: true, estimate: withNext };
    }
  }
  const finalTurn = estimateTurn(input.answer, input.contextChars, false);
  if (free >= total(finalTurn)) return { kind: 'evaluate', wantNext: false, estimate: finalTurn };
  return { kind: 'exhausted' };
}
