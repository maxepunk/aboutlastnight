/**
 * The console's environment, for a script that checks what the console runs.
 *
 * server.js loads reports/.env before anything else, and lib/llm/client.js reads the director's
 * model switches (OPUS_MODEL, SONNET_MODEL) from it when the module loads. A probe that skipped
 * the file would test the pinned models while the console ran the switched ones, and pass.
 * Call this first in a script's main(), before requiring lib/llm. A variable the shell already
 * sets wins, as it does for the server; a missing file changes nothing.
 */
'use strict';

const path = require('path');

/** @param {string} [file] - the env file; reports/.env by default */
function loadConsoleEnv(file = path.resolve(__dirname, '../../.env')) {
  require('dotenv').config({ path: file });
}

module.exports = { loadConsoleEnv };
