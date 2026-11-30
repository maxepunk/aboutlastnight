/**
 * how-to-play.html and press.html share the landing page's CSS. Landing
 * page work must not change them. Each page, at 375 and 1440 wide, must
 * match the fingerprint record.spec.js wrote to tests/layout/baseline/:
 * every element's position and key styles. When one differs, the failure
 * names the first element that changed.
 */

const fs = require('fs'), path = require('path');
const { test, expect } = require('../utils/fixtures');
const { open, fingerprintRecord, sha1 } = require('../utils/landing-measure');

const BASELINE = path.join(__dirname, 'baseline', 'fingerprints.json');
const PAGES = ['/how-to-play.html', '/press.html'];
const SIZES = [[375, 812], [1440, 900]];

for (const url of PAGES) {
  for (const [w, h] of SIZES) {
    const name = `${url} ${w}x${h}`;
    test(`${name} looks as it did before`, async ({ page }) => {
      if (!fs.existsSync(BASELINE)) throw new Error(`No baseline at ${BASELINE}. Record it first: RECORD=1 npm run test:layout -- record`);
      const baseline = JSON.parse(fs.readFileSync(BASELINE, 'utf8'))[name];
      if (!baseline) throw new Error(`The baseline has no fingerprint for ${name}`);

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
