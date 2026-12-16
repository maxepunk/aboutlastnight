/**
 * Which model writes the weave: the story meeting's first pitch and every rework of it.
 *
 * Fable since 2026-12-15 (the director's call): the pitch works out what the article argues
 * from everything the writer is handed, and on 112926 and 121126 Opus left out connections
 * that were in front of it. The rework runs on the same model, because fitting the
 * director's note to the whole story is the same work. The fact check and every later stage
 * stay on Opus.
 *
 * WEAVE_MODEL=opus in reports/.env puts both calls back on Opus, after a restart. It is the
 * director's switch, never a fallback: a call Fable cannot serve fails (docs/architecture/sdk.md,
 * "No model fallback"), and the failure says how to switch.
 *
 * Pure: no SDK, no I/O.
 *
 * @module weave-model
 */
'use strict';

/** The aliases WEAVE_MODEL takes (lib/llm/client.js MODEL_IDS), the default first. */
const WEAVE_MODELS = Object.freeze(['fable', 'opus']);

/**
 * The weave writer's and its rework's model. Unset or empty is the default; anything that is
 * not one of WEAVE_MODELS throws, so a mistyped switch never runs a session on the wrong model.
 *
 * @param {Object} [env=process.env]
 * @returns {string} 'fable' or 'opus'
 */
function weaveModel(env = process.env) {
  const raw = env.WEAVE_MODEL;
  if (raw === undefined || raw === null || String(raw).trim() === '') return WEAVE_MODELS[0];
  const name = String(raw).trim().toLowerCase();
  if (!WEAVE_MODELS.includes(name)) {
    throw new Error(`Invalid WEAVE_MODEL "${raw}": use ${WEAVE_MODELS.join(' or ')}, or leave it out for ${WEAVE_MODELS[0]}.`);
  }
  return name;
}

/** What the director can do when the plan's Fable allowance runs out. */
const FABLE_LIMIT_ADVICE = 'To go on with Opus, put WEAVE_MODEL=opus in reports/.env, restart the console and open this session again.';

/**
 * Whether a call failed because the plan's Fable allowance ran out. The CLI names it in its
 * message: "You've hit your Fable limit", or that Fable now runs on usage credits. The plan's
 * other limits (the session's, the week's) hold Opus too, so they are not this one.
 *
 * @param {Error} error
 * @returns {boolean}
 */
function isFableLimit(error) {
  const message = (error && error.message) || '';
  return /\bFable limit\b/i.test(message) || /\bFable\b.{0,80}\busage credits\b/i.test(message);
}

/**
 * Why the model did not serve a weave call, in the director's words, or null for a timeout,
 * which the page already words. Read for an error that is transient (lib/llm/retry.js) or the
 * Fable limit; only the Fable limit has a way round it.
 *
 * @param {Error} error
 * @returns {{reason: string, advice?: string}|null}
 */
function unservedReason(error) {
  const message = (error && error.message) || '';
  if (/SDK timeout/i.test(message)) return null;
  if (isFableLimit(error)) return { reason: "your plan's Fable limit is used up", advice: FABLE_LIMIT_ADVICE };
  if ((error && (error.apiErrorStatus === 429 || error.sdkSubtype === 'rate_limit')) || /rate_limit/.test(message)) {
    return { reason: 'Claude turned the call away for a usage limit' };
  }
  return { reason: 'Claude could not be reached' };
}

module.exports = { WEAVE_MODELS, FABLE_LIMIT_ADVICE, weaveModel, isFableLimit, unservedReason };
