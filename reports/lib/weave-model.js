/**
 * Which model writes the weave: the story meeting's first pitch and every rework of it.
 *
 * Opus since 2026-12-22 (the director's call), which is Opus 5.6 or the model OPUS_MODEL names.
 * Fable 5.2 wrote it from 2026-12-15, after Opus 5.5 left out connections that were in front of
 * it on 112926 and 121126, and wrote session 121326. When Opus 5.6 came out, 121326's saved
 * first-pitch prompt was sent to it, and the director read its first answer beside Fable's,
 * unlabelled, and chose Opus's. That was one pitch from each model on one session: no reweave
 * and no harder session has been compared. The rework runs on the same model as the pitch,
 * because fitting the director's note to the whole story is the same work.
 *
 * WEAVE_MODEL=fable in reports/.env puts both calls on Fable 5.2, after a restart. It is the
 * director's switch, never a fallback: a call its model cannot serve fails
 * (docs/architecture/sdk.md, "No model fallback"). Fable has a limit of its own on the director's
 * plan, and a failure that limit causes says how to go back to Opus.
 *
 * Pure: no SDK, no I/O.
 *
 * @module weave-model
 */
'use strict';

/** The aliases WEAVE_MODEL takes (lib/llm/client.js MODEL_IDS), the default first. */
const WEAVE_MODELS = Object.freeze(['opus', 'fable']);

/**
 * The weave writer's and its rework's model. Unset or empty is the default; anything that is
 * not one of WEAVE_MODELS throws, so a mistyped switch never runs a session on the wrong model.
 *
 * @param {Object} [env=process.env]
 * @returns {string} 'opus' or 'fable'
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

/** What the director can do when the plan's Fable allowance runs out: only a console switched to Fable meets it. */
const FABLE_LIMIT_ADVICE = 'To go on with Opus, take WEAVE_MODEL=fable out of reports/.env, restart the console and open this session again.';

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
 * Why the director's round did not run, in their words, or null for a timeout, which the page
 * already words. Only the Fable limit has a way round it, so only it brings advice.
 *
 * @param {Error} error
 * @param {{refused?: boolean, transient?: boolean}} [read] - how lib/llm/refusal.js and
 *   lib/llm/retry.js read the error
 * @returns {{reason: string, advice?: string}|null}
 */
function roundStoppedBy(error, { refused = false, transient = false } = {}) {
  const message = (error && error.message) || '';
  if (refused) return { reason: 'Claude declined the request' };
  if (/SDK timeout/i.test(message)) return null;
  if (/SDK schema stop/.test(message)) return { reason: "the writer's answer did not fit its form" };
  if (isFableLimit(error)) return { reason: "your plan's Fable limit is used up", advice: FABLE_LIMIT_ADVICE };
  if ((error && (error.apiErrorStatus === 429 || error.sdkSubtype === 'rate_limit')) || /rate_limit/.test(message)) {
    return { reason: 'Claude turned the call away for a usage limit' };
  }
  return { reason: transient ? 'Claude could not be reached' : 'the writer failed' };
}

module.exports = { WEAVE_MODELS, FABLE_LIMIT_ADVICE, weaveModel, isFableLimit, roundStoppedBy };
