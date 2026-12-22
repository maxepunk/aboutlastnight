/**
 * The probe scripts read the console's .env (scripts/lib/console-env.js; found in review,
 * 2026-12-22): without it a probe tested the pinned models while the console ran the director's
 * switched ones, and passed.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { loadConsoleEnv } = require('../../../scripts/lib/console-env');

describe('loadConsoleEnv', () => {
  let dir;
  const KEYS = ['OPUS_MODEL', 'SONNET_MODEL', 'ALN_CONSOLE_ENV_TEST'];
  const before = {};
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aln-console-env-'));
    KEYS.forEach((k) => { before[k] = process.env[k]; delete process.env[k]; });
  });
  afterEach(() => {
    KEYS.forEach((k) => { if (before[k] === undefined) delete process.env[k]; else process.env[k] = before[k]; });
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test("the file's switches reach the model pins, and a variable the shell sets wins", () => {
    const file = path.join(dir, '.env');
    fs.writeFileSync(file, 'OPUS_MODEL=claude-opus-5-5\nSONNET_MODEL=claude-sonnet-5-5\nALN_CONSOLE_ENV_TEST=file\n');
    process.env.ALN_CONSOLE_ENV_TEST = 'shell';
    loadConsoleEnv(file);
    const { resolveModelIds } = require('../../../lib/llm/client');
    expect(resolveModelIds()).toMatchObject({ opus: 'claude-opus-5-5', sonnet: 'claude-sonnet-5-5' });
    expect(process.env.ALN_CONSOLE_ENV_TEST).toBe('shell');
  });

  test('a missing file changes nothing', () => {
    loadConsoleEnv(path.join(dir, 'none.env'));
    expect(process.env.OPUS_MODEL).toBeUndefined();
  });

  test.each(['probe-sdk-isolation.js', 'check-sdk-startup.js', 'check-model-freshness.js', 'probe-content-bundle-channel.js'])(
    '%s loads it before it requires the model pins', (script) => {
      const source = fs.readFileSync(path.join(__dirname, '../../../scripts', script), 'utf8');
      const load = source.indexOf("require('./lib/console-env').loadConsoleEnv()");
      const pins = source.search(/require\('\.\.\/lib\/llm(\/client)?'\)/);
      expect(load).toBeGreaterThan(-1);
      expect(pins).toBeGreaterThan(load);
    });
});
