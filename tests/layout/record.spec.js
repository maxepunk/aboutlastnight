/**
 * Records the numbers the layout gates are judged by. Skipped unless RECORD=1.
 *
 *   PowerShell:  $env:RECORD=1; npm run test:layout -- record
 *   bash:        RECORD=1 npm run test:layout -- record
 *
 * The other pages' fingerprints are the state before the landing page work.
 * An existing tests/layout/baseline/fingerprints.json is never overwritten
 * unless RECORD_FINGERPRINTS=1 is set too, so a later re-record cannot
 * replace the before state with the after state.
 *
 * Needs the image mock-up's server on port 8010, started from the main
 * checkout: python .superpowers/brainstorm/image-upgrade/serve.py
 *
 * Writes tests/layout/targets.json (tracked) and the other pages'
 * fingerprints to tests/layout/baseline/ (local to this machine). Then
 * checks the bench measures the mock-up as the design spec does, which
 * proves the measurements were ported correctly.
 */

const fs = require('fs'), path = require('path');
const { test, expect } = require('../utils/fixtures');
const { WIDTHS, PHONE_WIDTHS, open, measure, contrast, arrowGaps, fingerprintRecord, sha1 } = require('../utils/landing-measure');

const MOCKUP = 'http://localhost:8010/.superpowers/brainstorm/image-upgrade/phone.html';
const TARGETS = path.join(__dirname, 'targets.json');
const BASELINE = path.join(__dirname, 'baseline');
const OTHER_PAGES = ['/how-to-play.html', '/press.html'];
const OTHER_SIZES = [[375, 812], [1440, 900]];
const ANCHORS = ['#book', '#faq', '#submit-evidence'];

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

test('record the baselines', async ({ page }) => {
  test.skip(process.env.RECORD !== '1', 'set RECORD=1 to record the baselines');
  test.setTimeout(10 * 60 * 1000);

  // Today's page and the mock-up at every width, and at the further phone sizes
  const widths = {};
  for (const size of [...WIDTHS, ...PHONE_WIDTHS]) {
    widths[key(size)] = { today: await landing(page, '/index.html', size), mockup: await landing(page, MOCKUP, size) };
  }

  // Section reach events at 1440 by 900
  const reach = [];
  const onConsole = (msg) => {
    const [tag, name] = msg.text().split(' ');
    if (tag === '[analytics]' && name.startsWith('reach_')) reach.push(name);
  };
  page.on('console', onConsole);
  await open(page, '/index.html', [1440, 900]);
  const stops = await page.evaluate(() => {
    const sections = [...document.querySelectorAll('section')].filter((s) => !s.parentElement.closest('section'));
    return [...sections, document.getElementById('otcContainer'), document.querySelector('footer')].map((el, i) => {
      el.dataset.reachStop = String(i);
      return i;
    });
  });
  for (const i of stops) {
    await page.evaluate((n) => document.querySelector(`[data-reach-stop="${n}"]`).scrollIntoView({ block: 'center', behavior: 'instant' }), i);
    await page.waitForTimeout(1300);
  }
  page.off('console', onConsole);
  reach.sort();

  // Where the in-page links land, below the booking bar
  const anchors = {};
  for (const [w, h] of [[375, 812], [1440, 900]]) {
    anchors[w] = {};
    await page.setViewportSize({ width: w, height: h });
    for (const hash of ANCHORS) {
      await page.goto('about:blank');   // a fresh load each time, not a jump within the page
      await page.goto('/index.html' + hash);
      await page.waitForTimeout(2500);
      anchors[w][hash] = await page.evaluate((sel) => {
        const gap = document.querySelector(sel).getBoundingClientRect().top - document.querySelector('.booking-bar').getBoundingClientRect().bottom;
        return Math.round(gap * 10) / 10;
      }, hash);
    }
  }

  // The other pages, element by element. Kept unless told to overwrite.
  const fingerprintFile = path.join(BASELINE, 'fingerprints.json');
  const keepFingerprints = fs.existsSync(fingerprintFile) && process.env.RECORD_FINGERPRINTS !== '1';
  const fingerprints = {};
  for (const url of keepFingerprints ? [] : OTHER_PAGES) {
    for (const size of OTHER_SIZES) {
      await open(page, url, size);
      const record = await fingerprintRecord(page);
      fingerprints[`${url} ${key(size)}`] = { sha1: sha1(record), record };
    }
  }
  if (keepFingerprints) {
    console.log(`Kept ${fingerprintFile}. Set RECORD_FINGERPRINTS=1 to record it again.`);
  } else {
    fs.mkdirSync(BASELINE, { recursive: true });
    fs.writeFileSync(fingerprintFile, JSON.stringify(fingerprints, null, 1) + '\n');
  }

  fs.writeFileSync(TARGETS, JSON.stringify({ widths, reach, anchors }, null, 2) + '\n');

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
});
