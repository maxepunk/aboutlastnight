/**
 * Records tests/layout/targets.json. Skipped unless RECORD=1.
 *
 *   PowerShell:  $env:RECORD=1; npm run test:layout -- record
 *   bash:        RECORD=1 npm run test:layout -- record
 *
 * READ THIS BEFORE RECORDING. `today` is measured from index.html as it is
 * in this checkout. It was recorded on 2026-11-29 from the page before the
 * landing photo upgrade, and that page no longer exists. Recording `today`
 * after the page has changed makes "today" mean the changed page, and every
 * check against it then compares the page with itself. Record only on a
 * checkout of the page you mean to be "before".
 *
 * `mockup` is measured from the design's mock-up, served on port 8010 from
 * the main checkout (python .superpowers/brainstorm/image-upgrade/serve.py;
 * that folder is not in git). When nothing answers on port 8010, the stored
 * `mockup` values are kept and the output says so.
 *
 * targets.json is written only once this record's own checks pass: the
 * bench measures the mock-up as the design spec does, and the ten reach_
 * names are in page order.
 *
 * The other pages' fingerprints are not recorded here: see
 * other-pages.spec.js (RECORD_FINGERPRINTS=1).
 */

const fs = require('fs'), path = require('path');
const { test, expect } = require('../utils/fixtures');
const { WIDTHS, PHONE_WIDTHS, open, measure, contrast, arrowGaps, reachNames, anchorLandings } = require('../utils/landing-measure');

const MOCKUP = 'http://localhost:8010/.superpowers/brainstorm/image-upgrade/phone.html';
const TARGETS = path.join(__dirname, 'targets.json');

// Page length of the mock-up at each width, from the design spec
const SPEC_MOCKUP_PX = { 375: 15034, 834: 15216, 1024: 15264, 1150: 14552, 1280: 14275, 1440: 14511, 1920: 15106, 2560: 15874 };
const SPEC_CONTRAST = 3.3;

const key = ([w, h]) => `${w}x${h}`;

async function landing(page, url, size) {
  await open(page, url, size);
  const heads = await contrast(page);
  return {
    ...(await measure(page)),
    contrast: heads.map(({ head, text, worst, average }) => ({ head, text, worst, average })),
    arrowGaps: await arrowGaps(page),
  };
}

/** True when the mock-up's server answers on port 8010. */
async function mockupServed() {
  try {
    const res = await fetch(MOCKUP, { signal: AbortSignal.timeout(3000) });
    return res.ok;
  } catch {
    return false;
  }
}

test('record the baselines', async ({ page }) => {
  test.skip(process.env.RECORD !== '1', 'set RECORD=1 to record the baselines');
  test.setTimeout(10 * 60 * 1000);

  const stored = JSON.parse(fs.readFileSync(TARGETS, 'utf8'));
  const measureMockup = await mockupServed();
  if (!measureMockup) {
    console.log(`[record] Nothing answers at ${MOCKUP}. Kept the stored mockup values in ${TARGETS}.`);
  }

  // Today's page and the mock-up at every width, and at the further phone sizes
  const widths = {};
  for (const size of [...WIDTHS, ...PHONE_WIDTHS]) {
    const mockup = measureMockup ? await landing(page, MOCKUP, size) : stored.widths[key(size)].mockup;
    if (!mockup) throw new Error(`No stored mockup values for ${key(size)}, and the mock-up is not served on port 8010`);
    widths[key(size)] = { today: await landing(page, '/index.html', size), mockup };
  }

  // Section reach events at 1440 by 900, and where the in-page links land
  const reach = await reachNames(page);
  const anchors = await anchorLandings(page);

  // The bench measures the mock-up as the spec does (the spec's widths only)
  for (const size of WIDTHS) {
    const mock = widths[key(size)].mockup;
    const want = SPEC_MOCKUP_PX[size[0]];
    expect(Math.abs(mock.px - want) / want, `mock-up page length at ${key(size)}: ${mock.px}px, spec ${want}px`).toBeLessThanOrEqual(0.01);
    expect(mock.contrast.length, `mock-up headers measured at ${key(size)}`).toBeGreaterThan(0);
    const worst = Math.min(...mock.contrast.map((c) => c.worst));
    expect(worst, `mock-up heading contrast at ${key(size)}`).toBeGreaterThanOrEqual(SPEC_CONTRAST);
  }
  expect(reach).toHaveLength(10);
  reach.forEach((name, i) => expect(name.startsWith(`reach_${String(i + 1).padStart(2, '0')}_`), name).toBe(true));
  expect(reach[0]).toBe('reach_01_hero');
  expect(reach[9]).toBe('reach_10_footer');

  // Only now that the checks above have passed
  fs.writeFileSync(TARGETS, JSON.stringify({ widths, reach, anchors }, null, 2) + '\n');
  console.log(`[record] Wrote ${TARGETS} (today from this checkout's index.html; mockup ${measureMockup ? 'measured' : 'kept'}).`);
});
