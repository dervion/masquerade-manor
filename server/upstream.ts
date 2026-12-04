// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Chooses the intent provider from environment variables (server-side only). Nothing else in the app names a model.
 *
 *   INTENT_PROVIDER            gemini | openai | custom. Default: gemini if GEMINI_API_KEY is set, else openai if
 *                              OPENAI_API_KEY is set, else custom if INTENT_API_URL and INTENT_API_KEY are set,
 *                              else none (the game uses the move buttons).
 *   GEMINI_API_KEY             Gemini Developer API key (required for gemini).
 *   GEMINI_MODEL               default gemini-3.8-flash. Replace the model here when Google retires it.
 *   GEMINI_THINKING_LEVEL      default low. minimal (fastest) for models that support it, e.g. gemini-3.5-flash-lite;
 *                              gemini-3.8-flash and Gemini 4 models reject minimal, so it is refused for them.
 *   GEMINI_MAX_OUTPUT_TOKENS   default 512, includes thinking tokens (hard cap per request).
 *   GEMINI_API_BASE            default https://generativelanguage.googleapis.com/v1beta
 *   OPENAI_API_KEY             OpenAI API key (for openai).
 *   OPENAI_MODEL               default gpt-6-luna (cheapest active model with structured outputs).
 *   OPENAI_REASONING_EFFORT    default none (none, minimal, low, medium, high, as the model supports).
 *   OPENAI_MAX_OUTPUT_TOKENS   default 256, includes reasoning tokens.
 *   OPENAI_API_BASE            default https://api.openai.com/v1
 *   INTENT_TOKEN_BUDGET        global tokens per day across all players (default 3,000,000; prompt + output + thinking).
 *   INTENT_API_URL, INTENT_API_KEY   the original custom endpoint contract.
 */
import { createGeminiUpstream, GEMINI_DEFAULTS } from './gemini';
import { createOpenAIUpstream, OPENAI_DEFAULTS } from './openai';
import { customUpstream, type Upstream } from './intentProxy';

export const DEFAULT_TOKEN_BUDGET = 3_000_000;
const LEVELS = new Set(['minimal', 'low', 'medium', 'high']);
/** Models whose docs say `minimal` returns an error (aistudio.google.com/docs/thinking, fetched 2026-12-02). */
const NO_MINIMAL = /^(gemini-3\.8-flash$|gemini-4-)/;
const EFFORTS = new Set(['none', 'minimal', 'low', 'medium', 'high']);

export interface ModelChecker { model: string; modelAvailable(signal?: AbortSignal): Promise<boolean> }

export interface UpstreamChoice {
  upstream?: Upstream;
  /** The provider's availability check (models.get), when it has one: Gemini and OpenAI. */
  checker?: ModelChecker;
  tokenBudget: { maxTokens: number; windowMs: number };
  /** Safe to log or show in /readyz: no key. */
  describe: { provider: 'gemini' | 'openai' | 'custom' | 'none'; model?: string; thinkingLevel?: string; reasoningEffort?: string; maxOutputTokens?: number; tokenBudgetPerDay: number };
  /** A configuration mistake that disables the provider (reported, never thrown). */
  problem?: string;
}

export function upstreamFromEnv(env: Record<string, string | undefined>, fetchImpl: typeof fetch = fetch): UpstreamChoice {
  const tb = Number(env.INTENT_TOKEN_BUDGET);
  const tokenBudget = { maxTokens: Number.isFinite(tb) && tb > 0 ? tb : DEFAULT_TOKEN_BUDGET, windowMs: 86_400_000 };
  const base = { tokenBudget, describe: { provider: 'none' as const, tokenBudgetPerDay: tokenBudget.maxTokens } };
  const wanted = (env.INTENT_PROVIDER || (env.GEMINI_API_KEY ? 'gemini' : env.OPENAI_API_KEY ? 'openai' : env.INTENT_API_URL && env.INTENT_API_KEY ? 'custom' : '')).toLowerCase();
  if (wanted === 'gemini') {
    if (!env.GEMINI_API_KEY) return { ...base, problem: 'INTENT_PROVIDER=gemini but GEMINI_API_KEY is not set' };
    const thinkingLevel = (env.GEMINI_THINKING_LEVEL || GEMINI_DEFAULTS.thinkingLevel).toLowerCase();
    const model = env.GEMINI_MODEL || GEMINI_DEFAULTS.model;
    if (!LEVELS.has(thinkingLevel)) return { ...base, problem: `GEMINI_THINKING_LEVEL must be minimal, low, medium or high (got ${thinkingLevel})` };
    if (thinkingLevel === 'minimal' && NO_MINIMAL.test(model)) return { ...base, problem: `GEMINI_THINKING_LEVEL=minimal is not supported by ${model}: use low, or a model such as gemini-3.5-flash-lite` };
    const mot = Number(env.GEMINI_MAX_OUTPUT_TOKENS);
    const gemini = createGeminiUpstream({
      apiKey: env.GEMINI_API_KEY, model, thinkingLevel,
      maxOutputTokens: Number.isInteger(mot) && mot > 0 ? Math.min(mot, 4096) : GEMINI_DEFAULTS.maxOutputTokens,
      baseUrl: env.GEMINI_API_BASE || undefined, fetchImpl,
    });
    return { upstream: gemini, checker: gemini, tokenBudget, describe: { provider: 'gemini', model: gemini.model, thinkingLevel: gemini.thinkingLevel, maxOutputTokens: gemini.maxOutputTokens, tokenBudgetPerDay: tokenBudget.maxTokens } };
  }
  if (wanted === 'openai') {
    if (!env.OPENAI_API_KEY) return { ...base, problem: 'INTENT_PROVIDER=openai but OPENAI_API_KEY is not set' };
    const reasoningEffort = (env.OPENAI_REASONING_EFFORT || OPENAI_DEFAULTS.reasoningEffort).toLowerCase();
    if (!EFFORTS.has(reasoningEffort)) return { ...base, problem: `OPENAI_REASONING_EFFORT must be none, minimal, low, medium or high (got ${reasoningEffort})` };
    const mot = Number(env.OPENAI_MAX_OUTPUT_TOKENS);
    const openai = createOpenAIUpstream({
      apiKey: env.OPENAI_API_KEY, model: env.OPENAI_MODEL || OPENAI_DEFAULTS.model, reasoningEffort,
      maxOutputTokens: Number.isInteger(mot) && mot > 0 ? Math.min(mot, 4096) : OPENAI_DEFAULTS.maxOutputTokens,
      baseUrl: env.OPENAI_API_BASE || undefined, fetchImpl,
    });
    return { upstream: openai, checker: openai, tokenBudget, describe: { provider: 'openai', model: openai.model, reasoningEffort: openai.reasoningEffort, maxOutputTokens: openai.maxOutputTokens, tokenBudgetPerDay: tokenBudget.maxTokens } };
  }
  if (wanted === 'custom') {
    if (!env.INTENT_API_URL || !env.INTENT_API_KEY) return { ...base, problem: 'INTENT_PROVIDER=custom needs INTENT_API_URL and INTENT_API_KEY' };
    return { upstream: customUpstream(env.INTENT_API_URL, env.INTENT_API_KEY, fetchImpl), tokenBudget, describe: { provider: 'custom', tokenBudgetPerDay: tokenBudget.maxTokens } };
  }
  if (wanted) return { ...base, problem: `Unknown INTENT_PROVIDER ${wanted}` };
  return base;
}
