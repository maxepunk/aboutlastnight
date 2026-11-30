/**
 * how-to-play.html and press.html share the landing page's CSS. Landing
 * page work must not change them. Each page, at 375 and 1440 wide, must
 * match its fingerprint in tests/layout/baseline/fingerprints.json: every
 * element's position and key styles. When one differs, the failure names
 * the first element that changed.
 *
 * The fingerprints are the "before" state, so they can only be made from a
 * checkout of the pages as they were before a change. The file is
 * git-ignored and local to each machine. Without it these tests skip.
 * To make it, on a checkout from before the change (no mock-up needed):
 *
 *   PowerShell:  $env:RECORD_FINGERPRINTS=1; npm run test:layout -- other-pages
 *   bash:        RECORD_FINGERPRINTS=1 npm run test:layout -- other-pages
 *
 * That records the fingerprints and nothing else, replacing any file there.
 */

const fs = require('fs'), path = require('path');
const { test, expect } = require('../utils/fixtures');
const { open, fingerprintRecord, sha1 } = require('../utils/landing-measure');

const BASELINE = path.join(__dirname, 'baseline', 'fingerprints.json');
const PAGES = ['/how-to-play.html', '/press.html'];
const SIZES = [[375, 812], [1440, 900]];
const RECORDING = process.env.RECORD_FINGERPRINTS === '1';
const MAKE_IT = 'RECORD_FINGERPRINTS=1 npm run test:layout -- other-pages';

test('record the other pages\' fingerprints', async ({ page }) => {
  test.skip(!RECORDING, 'set RECORD_FINGERPRINTS=1 to record the other pages\' fingerprints');
  const fingerprints = {};
  for (const url of PAGES) {
    for (const [w, h] of SIZES) {
      await open(page, url, [w, h]);
      const record = await fingerprintRecord(page);
      fingerprints[`${url} ${w}x${h}`] = { sha1: sha1(record), record };
    }
  }
  fs.mkdirSync(path.dirname(BASELINE), { recursive: true });
  fs.writeFileSync(BASELINE, JSON.stringify(fingerprints, null, 1) + '\n');
  console.log(`Wrote ${BASELINE}: the other pages as they are in this checkout are now "before".`);
});

for (const url of PAGES) {
  for (const [w, h] of SIZES) {
    const name = `${url} ${w}x${h}`;
    test(`${name} looks as it did before`, async ({ page }) => {
      test.skip(RECORDING, 'recording the fingerprints, not comparing');
      test.skip(!fs.existsSync(BASELINE), `No fingerprints at ${BASELINE}. The file holds every element's `
        + 'position and key styles on how-to-play.html and press.html as they were before a change, so it can '
        + 'only be made from a checkout of the pages from before that change. Make it there with: ' + MAKE_IT);
      const baseline = JSON.parse(fs.readFileSync(BASELINE, 'utf8'))[name];
      if (!baseline) throw new Error(`The fingerprints file has no fingerprint for ${name}. Make it again, from a checkout from before the change: ${MAKE_IT}`);

      await open(page, url, [w, h]);
      const record = await fingerprintRecord(page);
      const now = sha1(record);
      if (now !== baseline.sha1) {
        const i = record.findIndex((el, n) => JSON.stringify(el) !== JSON.stringify(baseline.record[n]));
        const at = i < 0 ? record.length : i;
        expect.soft(record[at], `element ${at} of ${record.length} (was ${baseline.record.length}) differs`).toEqual(baseline.record[at]);
      }
      expect(now).toBe(baseline.sha1);
    });
  }
}
