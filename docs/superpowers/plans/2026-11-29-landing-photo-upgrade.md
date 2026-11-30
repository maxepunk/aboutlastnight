# Landing Page Photo Upgrade Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put the approved photo layout on the landing page: four photo headers, a photo with five quotes, a six-step photo row, three object close-ups, and the spacing that pays for them.

**Architecture:** The four new patterns go in `css/images.css`, which only `index.html` loads, so they cannot touch another page. Section backgrounds and spacing change in `css/layout.css` on selectors only the landing page uses; selectors other pages share get landing-only overrides keyed on an id or an ancestor. Markup is written by hand in `index.html` between comment markers. Photos are made once by a script that stays outside the repo. Checks are new specs in the repo's existing Playwright suite under `tests/`, run against pages served with the analytics tag and the booking widget stripped.

**Tech Stack:** HTML and CSS for the site. Playwright on Node 24 for checks (`tests/`, already in the repo, not yet installed on this machine). Python 3 with Pillow for the one-off photo script.

**Spec:** `docs/superpowers/specs/2026-11-29-landing-photo-upgrade-design.md`. Read it before any task. Its tables are the source of every value here.

## Global Constraints

- The site gains no JavaScript, no dependency and no build step. `js/` is not edited.
- No top-level `<section>` is added, removed or reordered.
- The analytics tag in the page head stays byte for byte as it is. So does the JSON-LD block.
- `how-to-play.html`, `press.html`, `playtest.html` and `feedback.html` must look the same after as before.
- Never open the real `index.html` on `localhost` in a browser except through the test fixture from Task 1. A bare load sends a page view to GA4.
- No sentence of the page's copy is deleted. Strings in this plan are exact.
- Layouts: **phone** up to 768 pixels wide, **wide** from 769, six-across row from 1200. Page colour `#0a0a0a`.
- Inside `.explanation-section`, new markup uses no bare `<p>` that would pick up that section's paragraph styling.
- Photos ship as sRGB JPEG with no camera data.
- Work on branch `worktree-landing-photo-upgrade`, in the worktree at `.claude/worktrees/landing-photo-upgrade`. Commit at the end of each task. Never `--no-verify`. Nothing is merged to `main` or pushed until Max says so.
- **`$MAIN`** is the original checkout, the folder that holds `.superpowers/`. In a worktree it is the first line of `git worktree list`. The mock-up and the photo exports live only there: `$MAIN/.superpowers/brainstorm/image-upgrade/` (called `$MOCK` below). `$MOCK/build.py` holds the mock-up's CSS block, which later tasks port from.

## Review Focus

Conditions the spec implies and no task would otherwise test, most likely first. Each has a test in the task named.

1. **A photo is slow or fails to load.** The page must keep its shape and its headings must stay readable. Test in Task 6: with every `images/aln-*` request aborted, page length at 375 and 1440 equals the normal length.
2. **Widths at the edges.** 360 and 414 phones, and the breakpoints themselves: 768, 769, 1199, 1200. Tests in Task 3 (contrast and sideways scroll at 360, 414, 768, 769) and Task 5 (row layout at 1199 and 1200).
3. **A content editor makes a step's line twice as long.** The row must not scroll the page sideways and the six photos must stay level. Test in Task 5.
4. **Keyboard only.** The phone row scrolls sideways; a keyboard user must be able to reach it and move it. Test in Task 5.
5. **Reduced motion.** With `prefers-reduced-motion: reduce`, every new photo is still visible once scrolled to. Test in Task 6.

## File Structure

| File | Change | Owner task |
|---|---|---|
| `tests/utils/strip.js` | new: strip the analytics tag and the widget from HTML | 1 |
| `tests/utils/fixtures.js` | new: Playwright `test` that serves stripped pages | 1 |
| `tests/utils/html-structure.js` | new: tag-nesting and duplicate-id check, stands in for `tidy` | 1 |
| `tests/utils/landing-measure.js` | new: page measurements run in the browser | 1 |
| `tests/utils/jpeg-info.js`, `tests/utils/landing-photos.js` | new: read size and metadata from a JPEG header; the list of landing photos and their size rules | 2 |
| `tests/quick/bench.spec.js` | new: unit tests for the three utilities above | 1, 2 |
| `tests/quick/landing-structure.spec.js` | new: markup contract, grows each task | 3 to 6 |
| `tests/layout/*.spec.js` | new: measured checks at many widths | 1, 3 to 6 |
| `tests/layout/targets.json` | new: recorded numbers the gates compare against | 1 |
| `tests/playwright.config.js`, `tests/run-tests.js`, `tests/package.json` | a third mode, `layout`; Windows server command | 1 |
| `tests/quick/*.spec.js` (three existing) | import `test` from the fixture | 1 |
| `images/aln-10-…` to `aln-26-…` | 17 new photos; four old files deleted | 2, 4, 5, 6 |
| `css/base.css` | `--side` variable | 3 |
| `css/layout.css` | section backgrounds and padding | 3 |
| `css/images.css` | four new patterns; strip gutters; interlude rules removed | 3, 4, 5 |
| `css/components.css` | phone spacing, scoped to the landing page | 6 |
| `index.html` | all markup | 3, 4, 5 |
| `CLAUDE.md`, `docs/*`, `tests/README.md` | describe the result | 7 |

---

### Task 1: Test bench and recorded baselines

Nothing on the site changes in this task. It ends with the old tests green, the new utilities tested, and a file of recorded numbers.

**Files:**
- Create: `tests/utils/strip.js`, `tests/utils/fixtures.js`, `tests/utils/html-structure.js`, `tests/utils/landing-measure.js`, `tests/quick/bench.spec.js`, `tests/layout/record.spec.js`, `tests/layout/other-pages.spec.js`, `tests/layout/targets.json`
- Modify: `tests/playwright.config.js`, `tests/run-tests.js`, `tests/package.json`, `tests/quick/critical-elements.spec.js`, `tests/quick/forms-submit.spec.js`, `tests/quick/playtest-capacity.spec.js`, `.gitignore`

**Interfaces:**
- Produces, for every later task:
  - `const { test, expect } = require('../utils/fixtures');` Every page a test opens is served stripped. No spec imports `@playwright/test` directly.
  - `stripAnalytics(html: string): string` and `replaceWidget(html: string): string` from `strip.js`.
  - `checkStructure(html: string): string[]` from `html-structure.js`. Empty array means sound.
  - From `landing-measure.js`:
    - `WIDTHS: [number, number][]` = `[[375,812],[834,1112],[1024,768],[1150,800],[1280,800],[1440,900],[1920,1080],[2560,1300]]`
    - `open(page, path, [w, h]): Promise<void>` sets the viewport, loads the page, then runs `prepare`.
    - `prepare(page): Promise<void>`
    - `measure(page): Promise<{ px, screens, firstPx, share, widgetPx }>`
    - `contrast(page): Promise<{ head: string, worst: number, average: number }[]>` where `head` is the section's id or first class
    - `arrowGaps(page): Promise<{ faq: number, makers: number }>` smallest gap in pixels
    - `fingerprint(page): Promise<string>`
  - `tests/layout/targets.json`: `{ "widths": { "375x812": { "today": {...}, "mockup": {...} }, ... }, "reach": string[], "anchors": { "375": { "#book": n, "#faq": n, "#submit-evidence": n }, "1440": {...} } }`
  - `npm run test:layout` in `tests/`.

- [ ] **Step 1: Install the suite.** Max approved this download with the plan. In `tests/`: `npm install`, then `npx playwright install chromium`. Commit the `package-lock.json` it writes.

- [ ] **Step 2: Add the `layout` mode.**
  - `playwright.config.js`: `testDir` is `./quick`, `./comprehensive` or `./layout` by `TEST_MODE`. `layout` runs headless, 60 second timeout, no retries, 4 workers. The server command is `python -m http.server 8000` on Windows (`process.platform === 'win32'`) and stays `python3` elsewhere.
  - `run-tests.js`: accept `--mode=layout` with quick mode's defaults.
  - `package.json`: `"test:layout": "node run-tests.js --mode=layout"`.
  - `.gitignore`: add `tests/layout/baseline/`, `tests/playwright-report/` and `tests/test-results/`. The last two hold a tracked file each that every run rewrites; stop tracking them with `git rm --cached`.

- [ ] **Step 3: Write failing unit tests** in `tests/quick/bench.spec.js`. These run in Node and open no page.

```js
const fs = require('fs'), path = require('path');
const { test, expect } = require('@playwright/test');   // the one file allowed to: fixtures.js does not exist yet
const { stripAnalytics, replaceWidget } = require('../utils/strip');
const { checkStructure } = require('../utils/html-structure');
const ROOT = path.join(__dirname, '..', '..');
const page = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8');

test('strip removes the analytics tag from every page', () => {
  for (const name of ['index.html', 'how-to-play.html', 'press.html', 'playtest.html', 'feedback.html']) {
    const out = stripAnalytics(page(name));
    expect(out).not.toContain('googletagmanager');
    expect(out).not.toContain('gtag(');
  }
});
test('strip throws when the tag is not where it expects', () => {
  expect(() => stripAnalytics('<html><script src="https://www.googletagmanager.com/gtag/js"></script></html>')).toThrow();
});
test('replaceWidget leaves an 800px box with the same id and the #book anchor', () => {
  const out = replaceWidget(page('index.html'));
  expect(out).toContain('<div id="book"></div>');
  expect(out).toMatch(/<div id="otcContainer" style="height:800px;max-width:800px;margin:0 auto"><\/div>/);
  expect(out).not.toContain('scroll guard');
  expect(out).not.toContain('scrollToTop');   // the embed script and its guard both handle that message
});
test('replaceWidget returns other pages unchanged', () => {
  expect(replaceWidget(page('press.html'))).toBe(page('press.html'));
});
test('structure check passes today\'s pages', () => {
  for (const name of ['index.html', 'how-to-play.html', 'press.html']) expect(checkStructure(page(name))).toEqual([]);
});
test('structure check catches bad nesting, a stray close and a repeated id', () => {
  expect(checkStructure('<div><p>a</div>')).toHaveLength(1);
  expect(checkStructure('<div></div></section>')).toHaveLength(1);
  expect(checkStructure('<div id="a"></div><span id="a"></span>')).toHaveLength(1);
  expect(checkStructure('<p>a<br><img src="x"><!-- <div> --></p><script>if (a < b) {}</script>')).toEqual([]);
});
```

- [ ] **Step 4: Run them and see them fail.** `cd tests && npx playwright test quick/bench.spec.js`. Expected: FAIL, cannot find module `../utils/strip`.

- [ ] **Step 5: Implement `strip.js` and `html-structure.js`.**
  - `stripAnalytics` removes the block from `<!-- Google tag (gtag.js) -->` through the closing `</script>` of the inline script that follows the async one. If `googletagmanager` is still present afterwards, throw.
  - `replaceWidget` replaces everything from `<!-- ⚠ DO NOT EDIT: Booking widget scroll guard ⚠ -->` through the `</script>` that follows `<div id="otcContainer" ...></div>` with `<div id="book"></div>\n<div id="otcContainer" style="height:800px;max-width:800px;margin:0 auto"></div>`. This matches `common()` in `$MOCK/build.py`, so measurements compare like with like.
  - `checkStructure` walks tags in order with a stack. Void elements and comments are skipped; the text of `<script>` and `<style>` is not parsed. Every other element must be closed explicitly and in order. If one of today's three pages fails that rule, report the lines to the controller before loosening anything.

- [ ] **Step 6: Run them and see them pass.** Same command. Expected: 6 passed.

- [ ] **Step 7: Write `fixtures.js`.** `test` extends Playwright's with one automatic context fixture: every request for a document whose path ends in `.html` or `/` is fetched, passed through `stripAnalytics` then `replaceWidget`, and fulfilled; requests to `googletagmanager.com`, `google-analytics.com` and `doubleclick.net` are aborted. Re-export `expect`. Change the import line of the three existing quick specs and of `bench.spec.js` to `require('../utils/fixtures')`.

- [ ] **Step 8: Run the whole quick suite.** `cd tests && npm run test:quick`. Expected: every existing test passes. If a test that needs the real widget fails (`#otcContainer iframe`), change it to assert `#otcContainer` is visible and say so in the commit.

- [ ] **Step 9: Write `landing-measure.js`.** Port, do not redesign:
  - `prepare`: set `scroll-behavior: auto`; add class `visible` and `transition: none` to every `.fade-in-section, .memory-block, .testimonial, .personnel-file`; set every `img` to `loading="eager"` and wait for each to load or fail; wait for `document.fonts.ready`; remove class `sticky` from `.booking-bar`.
  - `measure`: `measureInFlow` from `$MOCK/mockup.html`, unchanged, with `screens = px / innerHeight` and the pixel values kept alongside.
  - `contrast`: `window.__contrast` from the JS block of `$MOCK/build.py`, with one change. The mock-up reads fade stops from a `data-stops` attribute. Read them from the computed `background-image` of `.photo-head__fade` instead, accepting stop positions written as `Npx`, `N%` or `calc(100% - Npx)`.
  - `arrowGaps`: for each `.faq-item` and `.personnel-file`, the arrow's left edge is the item's right edge minus its right border minus the `::after` width; the gap is that minus the right-most edge of the text in `.faq-question`, or in `h3` and `.subtitle`. Return the smallest of each kind.
  - `fingerprint`: for every element in `<body>` except `script` and `style`: tag, class, bounding box rounded to whole pixels, and computed `padding`, `margin`, `background-image`, `font-size`, `color`, `display`. Return the SHA-1 of the JSON.

- [ ] **Step 10: Record the baselines.** Start the mock-up's server from `$MAIN`: `python .superpowers/brainstorm/image-upgrade/serve.py` (port 8010). Write `tests/layout/record.spec.js`, which is skipped unless `RECORD=1`, and which:
  - measures this checkout's `/index.html` at every entry of `WIDTHS` into `today`;
  - measures `http://localhost:8010/.superpowers/brainstorm/image-upgrade/phone.html` at the same widths into `mockup`;
  - at 1440 by 900, scrolls to each top-level `<section>`, to `#otcContainer` and to the footer, waits 1.3 seconds at each, and collects the `reach_` names from console messages that start `[analytics]` into `reach`;
  - at 375 and 1440, loads `/index.html#book`, `#faq` and `#submit-evidence`, waits 2.5 seconds, and records the target's top minus the booking bar's bottom into `anchors`;
  - writes fingerprints of `/how-to-play.html` and `/press.html` at `[375,812]` and `[1440,900]` to `tests/layout/baseline/`;
  - writes `targets.json`;
  - asserts the bench agrees with the spec, which proves the port: `mockup` page length within 1% of 15,034 at 375, 15,216 at 834, 15,264 at 1024, 14,552 at 1150, 14,275 at 1280, 14,511 at 1440, 15,106 at 1920 and 15,874 at 2560; `mockup` contrast 3.3 or better at every width; `reach` has ten names running `reach_01_hero` to `reach_10_footer`.

  Run: `cd tests && RECORD=1 npm run test:layout -- record` (PowerShell: `$env:RECORD=1; npm run test:layout -- record`). Expected: 1 passed, `targets.json` written.

- [ ] **Step 11: Write `tests/layout/other-pages.spec.js`.** For `/how-to-play.html` and `/press.html` at both sizes, `fingerprint` equals the recorded one. This is the spec's before-and-after comparison of the other pages. A fingerprint is used in place of a screenshot because it does not flicker with the pages' animations and it names the element that moved. Run `npm run test:layout -- other-pages`. Expected: 4 passed.

- [ ] **Step 12: Commit.**

```bash
git add tests .gitignore
git commit -m "Tests: serve stripped pages, add layout mode and recorded baselines"
```

---

### Task 2: Photo files

**Files:**
- Create: `tests/utils/jpeg-info.js`, `tests/utils/landing-photos.js`, `tests/quick/landing-files.spec.js`, 17 files in `images/`
- Create outside the repo: `$MOCK/make_site_photos.py`
- Modify: `images/aln-08-couch-laughing.jpg`, `tests/quick/bench.spec.js`

**Interfaces:**
- Produces: `jpegInfo(file: string): { width, height, exif: boolean, icc: string | null, progressive: boolean }` from `tests/utils/jpeg-info.js`, and `LANDING_PHOTOS: { file: string, rule: '1600 wide' | '1200 wide' | 'short side 640' | '600 by 600' }[]` from `tests/utils/landing-photos.js`, holding the table below.

| File | From `$MOCK/exports/` | Rule |
|---|---|---|
| `aln-10-marcus-wall.jpg` | `p34.jpg` | 1600 wide |
| `aln-12-strangers.jpg` | `p28.jpg` | 1600 wide |
| `aln-17-evidence-wall.jpg` | `p242.jpg` | 1600 wide |
| `aln-25-doorway.jpg` | `p241.jpg` | 1600 wide |
| `aln-11-laugh.jpg` | `p26.jpg` | 1200 wide |
| `aln-16-side-talk.jpg` | `p29.jpg` | 1200 wide |
| `aln-23-two-players.jpg` | `p2.jpg` | 1200 wide |
| `aln-24-document.jpg` | `p24.jpg` | 1200 wide |
| `aln-26-the-room.jpg` | `p240.jpg` | 1200 wide |
| `aln-18-lockbox.jpg` | `p57.jpg` | short side 640 |
| `aln-19-scan.jpg` | `p55.jpg` | short side 640 |
| `aln-20-whisper.jpg` | `p93.jpg` | short side 640 |
| `aln-21-board.jpg` | `p227.jpg` | short side 640 |
| `aln-22-group.jpg` | `p23.jpg` | short side 640 |
| `aln-13-scanner.jpg` | `p209.jpg`, crop box (530, 418, 1587, 1475) | 600 by 600 |
| `aln-14-tokens.jpg` | `p49.jpg`, crop box (131, 503, 1177, 1549) | 600 by 600 |
| `aln-15-terminal.jpg` | `p251.jpg`, crop box (383, 679, 1253, 1549) | 600 by 600 |
| `aln-08-couch-laughing.jpg` | the file already in `images/` | short side 640 |

Crop boxes are left, top, right, bottom in the export's own pixels. They reproduce the mock-up's framing: the photo's centre square, enlarged by `s` about a point `(ox, oy)`, shows the region starting at `ox·(1 − 1/s)` and `oy·(1 − 1/s)` of that square, `1/s` of it wide.

- [ ] **Step 1: Write the failing tests.** Add to `bench.spec.js`:

```js
const { jpegInfo } = require('../utils/jpeg-info');
test('jpegInfo reads a file already on the site', () => {
  const i = jpegInfo(path.join(ROOT, 'images', 'aln-01-arrival.jpg'));
  expect([i.width, i.height]).toEqual([1600, 900]);
  expect(i.exif).toBe(false);
  expect(i.icc).toMatch(/sRGB/);
});
```

  And `tests/quick/landing-files.spec.js`, one test per rule kind over `LANDING_PHOTOS`:
  - every file exists;
  - "1600 wide" and "1200 wide": `width` is exactly that;
  - "short side 640": `Math.min(width, height) === 640`;
  - "600 by 600": both are 600;
  - every file: `exif === false`, and `icc` is `null` or matches `/sRGB/`;
  - the 18 files plus `aln-01-arrival.jpg`, `aln-05-intergenerational.jpg`, `aln-06-joy-bar.jpg` and `aln-07-flashlights.jpg` total no more than 2,700 KB (`KB` is 1,024 bytes);
  - `aln-07-flashlights.jpg` is still 1600 by 1200, because the JSON-LD block points at it.

- [ ] **Step 2: Run and see them fail.** `npx playwright test quick/bench.spec.js quick/landing-files.spec.js`. Expected: FAIL, missing module, then missing files.

- [ ] **Step 3: Implement `jpegInfo`.** Walk the JPEG's segments from the start. Size is in the first `SOF0`, `SOF1` or `SOF2` segment; `SOF2` means progressive. `exif` is true when an `APP1` segment starts with `Exif\0\0`. `icc` is the printable text of the first `APP2` segment that starts with `ICC_PROFILE\0`, or `null`.

- [ ] **Step 4: Write `$MOCK/make_site_photos.py`.** `python -I make_site_photos.py <exports dir> <repo images dir>`. Start from `$MOCK/size_exports.py`: same sRGB conversion from the embedded profile, same Lanczos resize, never enlarge. Differences: the table above drives names and sizes; objects are cropped to their box before resizing; every file is saved at quality 82, progressive, optimised, with no profile and no metadata; the couch is read from the repo's `images/` and written back.

- [ ] **Step 5: Run it** from the repo root: `python -I "$MAIN/.superpowers/brainstorm/image-upgrade/make_site_photos.py" "$MAIN/.superpowers/brainstorm/image-upgrade/exports" images`. Expected: 18 lines, one per file, total between 1,800 and 2,000 KB for the 18.

- [ ] **Step 6: Run the tests and see them pass.** Expected: all pass. Then open each of the three object files and compare it by eye with the same object in `$MOCK/phone.html`'s object row; the framing must match.

- [ ] **Step 7: Commit.**

```bash
git add images tests
git commit -m "Site: add 17 landing photos sized for their slots"
```

---

### Task 3: Section backgrounds, gutters and the four photo headers

**Files:**
- Modify: `css/base.css`, `css/layout.css` (`.narrative` 77-84, `.party-scene` to `.party-content` 94-118, `.creators` 121-129, `.interest-form` 137-143, `.faq-section` 274-279, after `.explanation-section` 371-378), `css/images.css` (strip rules 214-220, new header pattern), `index.html` (162-164, 212, 269, 398, 473)
- Create: `tests/quick/landing-structure.spec.js`, `tests/layout/headers.spec.js`

**Interfaces:**
- Consumes: Task 1's fixture and measurements; Task 2's four header files.
- Produces: `--side` on `:root`; classes `photo-head`, `photo-head__fade`, `photo-head--dim`, `photo-head--early`; on each `.photo-head` the inline properties `--h`, `--pos`, `--h-wide`, `--pos-wide`.

- [ ] **Step 1: Write the failing tests.**

  `landing-structure.spec.js` (opens `/index.html` once per test):

```js
const HEADS = [
  { section: 'section.party-scene', file: 'aln-10-marcus-wall.jpg', marker: 'EDITABLE IMAGE: WHAT HAPPENED HEADER', mod: null },
  { section: '#narrative', file: 'aln-12-strangers.jpg', marker: 'EDITABLE IMAGE: FRAGMENTED MEMORIES HEADER', mod: null },
  { section: '#what-exactly-is-about-last-night', file: 'aln-17-evidence-wall.jpg', marker: 'EDITABLE IMAGE: WHAT EXACTLY HEADER', mod: 'photo-head--dim' },
  { section: '#faq', file: 'aln-25-doorway.jpg', marker: 'EDITABLE IMAGE: FAQ HEADER', mod: 'photo-head--early' },
];
```

  For each: the section's first element child is `.photo-head` (with `mod` when given); its `img` has that `src`, non-empty `alt`, `loading="lazy"`, and `width` and `height` equal to the file's own (`jpegInfo`); the raw HTML contains the marker. Also: no `.party-overlay`; neither `.explanation-section` on the page has a `style` attribute; `checkStructure` of the raw file is empty; the top-level `<section>` list, as id or first class, is still `hero, party-scene, narrative, what-exactly-is-about-last-night, creators, why-we-made-this, faq, submit-evidence`.

  `layout/headers.spec.js`, for each size in `WIDTHS` plus `[360,740]`, `[414,896]`, `[768,1024]`, `[769,1024]`:
  - header heights are `[270, 280, 260, 220]` up to 768 wide and `[480, 430, 410, 300]` from 769;
  - `contrast` gives `worst >= 3.3` for all four;
  - `document.documentElement.scrollWidth <= innerWidth`;
  - each header's left edge is 0 and its width is the page's (`document.documentElement.clientWidth`);
  - `.party-scene, .narrative, #what-exactly-is-about-last-night, #why-we-made-this, .creators, .faq-section, .interest-form` each have computed `background-image: none` and `background-color: rgb(10, 10, 10)`.

- [ ] **Step 2: Run and see them fail.** `npm run test:quick -- landing-structure` and `npm run test:layout -- headers`. Expected: FAIL on the first assertion of each.

- [ ] **Step 3: CSS.**
  - `css/base.css`: add `--side: 1.25rem;` to `:root`.
  - Before editing, search all five stylesheets for every other rule on the selectors below, media queries included. The mock-up's values applied at every width, so a phone-only override of one of these paddings is deleted.
  - `css/layout.css`, selectors only the landing page uses, edited in place:

    | Selector | Padding | Background | Also |
    |---|---|---|---|
    | `.narrative` | `0 var(--side) 3.5rem` | `#0a0a0a` | |
    | `.party-scene` | | `#0a0a0a` | drop `min-height`, `display: flex`, `align-items`, `background-position`; delete the `.party-overlay` rule |
    | `.party-content` | `0 var(--side) 3.5rem` | | |
    | `.creators` | `3.5rem var(--side)` | `#0a0a0a` | |
    | `.interest-form` | `6rem var(--side)` | `#0a0a0a` | |
    | `.faq-section` | `0 var(--side) 3.5rem` | `#0a0a0a` | |

  - `.explanation-section` is shared with `how-to-play.html`. Leave its rule alone. Add after it:
    `#what-exactly-is-about-last-night { padding: 0 var(--side) 3.5rem; background: #0a0a0a; }` and `#why-we-made-this { padding: 3.5rem var(--side) 5rem; background: #0a0a0a; }`.
  - `css/images.css`: the two remaining strips cancel the new gutter: `width: calc(100% + 2 * var(--side))`, side margins `calc(-1 * var(--side))`. Their top and bottom margins stay as they are; the paddings they cancel (5rem and 6rem) have not changed.
  - `css/images.css`, new "photo header" block. Port `.photo-head` from `$MOCK/build.py` with these decisions:
    - No JavaScript and no `data-stops`. Fades are these gradients, top to bottom, each stop given as (how solid, distance above the bottom edge):

      | Rule | Phone | Wide |
      |---|---|---|
      | `.photo-head__fade` | 0 at the top, .1 at 165px, .68 at 105px, solid from 62px | 0 at the top, .06 at 250px, .62 at 165px, .93 at 120px, solid from 88px |
      | `.photo-head--dim .photo-head__fade` | .15 at the top, .35 at 156px, .8 at 100px, solid from 62px | .1 at the top, .1 at 250px, .62 at 165px, .93 at 120px, solid from 88px |
      | `.photo-head--early .photo-head__fade` | 0 at the top, .1 at 132px, .72 at 92px, solid from 62px | 0 at the top, .06 at 200px, .62 at 145px, .93 at 112px, solid from 88px |

      Write each stop as `rgba(10,10,10,A) calc(100% - Npx)` and the solid one as `#0a0a0a calc(100% - Npx)`.
    - Height is `var(--h)` on a phone and `var(--h-wide)` from 769. The image's `object-position` is `var(--pos)` and `var(--pos-wide)`.
    - The header cancels its section's side padding inside `.narrative`, `.explanation-section` and `.faq-section`. `.party-scene` has no side padding, so no margin there.
    - The element after the header gets `position: relative` and `margin-top: -58px` on a phone, `-84px` from 769. Keep the mock-up's second selector, `.explanation-section > .photo-head + .content-container`, or `layout.css`'s own margin on that container wins.

- [ ] **Step 4: Markup.** Remove `<div class="party-overlay"></div>` and both `style="..."` attributes on the `.explanation-section` tags. Insert each header as the first child of its section, under a marker in the page's box style:

```html
        <!-- ═══════════════════════════════════════════════════════ -->
        <!-- EDITABLE IMAGE: FRAGMENTED MEMORIES HEADER              -->
        <!-- SAFE TO EDIT: Replace src, update alt text              -->
        <!-- DO NOT EDIT: class names. The four values in style=     -->
        <!--   are TUNED to this photo: --h and --pos are its height -->
        <!--   and crop on a phone, --h-wide and --pos-wide on       -->
        <!--   wider screens. A new photo needs new values, and the  -->
        <!--   heading over it must still be easy to read.           -->
        <!-- FIND WITH: Search for "FRAGMENTED MEMORIES HEADER" or   -->
        <!--   "aln-12-strangers"                                    -->
        <!-- ═══════════════════════════════════════════════════════ -->
        <div class="photo-head" style="--h: 280px; --pos: 50% 30%; --h-wide: 430px; --pos-wide: 50% 12%;">
            <img src="images/aln-12-strangers.jpg"
                 alt="A row of players sizing each other up under blue light"
                 width="1600" height="901" loading="lazy">
            <div class="photo-head__fade"></div>
        </div>
```

  The other three, same shape:

  | Section | Class | `--h` | `--pos` | `--h-wide` | `--pos-wide` | File | Alt |
  |---|---|---|---|---|---|---|---|
  | `.party-scene` | `photo-head` | 270px | 35% 50% | 480px | 50% 7% | `aln-10-marcus-wall.jpg` | Three players react in front of a graffiti wall that reads "Marcus always wins" |
  | "What exactly is" | `photo-head photo-head--dim` | 260px | 40% 50% | 410px | 50% 12% | `aln-17-evidence-wall.jpg` | Two players study a glowing wall of evidence bags |
  | `#faq` | `photo-head photo-head--early` | 220px | 50% 45% | 300px | 50% 45% | `aln-25-doorway.jpg` | A dark doorway opening onto the neon-lit game room |

  Use each file's own `width` and `height`. Write the quotation marks in the first alt as `&quot;`.

- [ ] **Step 5: Run and see them pass.** Both commands from Step 2, plus `npm run test:layout -- other-pages`. Expected: all pass. The fingerprints of the other two pages must not have moved.

- [ ] **Step 6: Commit.**

```bash
git add css index.html tests
git commit -m "Site: photo headers on four sections; plain section backgrounds"
```

---

### Task 4: A photo with each of five quotes

**Files:**
- Modify: `index.html` (178-203, 236-251, 255-262, 326-330, and the quotes that start "A way to not only recover" and "My group and I were amazed"), `css/images.css`, `tests/quick/landing-structure.spec.js`
- Create: `tests/layout/quote-pairs.spec.js`
- Delete: `images/aln-09-accusation.jpg`

**Interfaces:**
- Consumes: Task 2's files.
- Produces: classes `quote-pair`, `quote-pair--left`, `quote-pair--right`, `quote-photo`.

| # | Quote starts | Side | File | Crop | Alt | Marker name |
|---|---|---|---|---|---|---|
| 1 | Solving a murder | left | `aln-11-laugh.jpg` | `60% 30%` | Two players lean over a scanner and a clue sheet, one of them laughing | PHOTO WITH THE FIRST TRI-CITY QUOTE |
| 2 | The experience isn't just | right | `aln-16-side-talk.jpg` | `50% 20%` | Two players talking quietly, face to face | PHOTO WITH THE SF CHRONICLE QUOTE |
| 3 | The setup is unique | left | `aln-07-flashlights.jpg` | `50% 10%` | keep the alt this photo has today | PHOTO WITH THE FIRST PLAYER QUOTE |
| 4 | A way to not only recover | right | `aln-24-document.jpg` | `50% 0%` | Two players showing off a document they found | PHOTO WITH THE SECOND TRI-CITY QUOTE |
| 5 | My group and I were amazed | left | `aln-26-the-room.jpg` | `50% 45%` | The empty game room, lit purple and green, graffiti across the walls | PHOTO WITH THE LAST PLAYER QUOTE |

- [ ] **Step 1: Write the failing tests.**
  - Structure: exactly five `.quote-pair`, in page order matching the table. Each is a direct child of `<body>`, carries the side class, and holds exactly one `.quote-photo.fade-in-section` then one `.testimonial`. The `img` has the file, the alt, `style` containing `object-position: <crop>`, `loading="lazy"`, real `width` and `height`. The raw HTML has `EDITABLE IMAGE: <marker name>` five times over. The HTML contains none of `section-interlude-image`, `aln-09-accusation`, `ACCUSATION INTERLUDE`, `FRAGMENTED MEMORIES FULL-BLEED`. `#narrative` contains no `.section-closer-image`. The quote "Overall it was a lot of fun" is not inside a `.quote-pair`.
  - `layout/quote-pairs.spec.js`:
    - at `[375,812]`: each photo is 375 wide and `375 × 9/16` tall, within 1 pixel; the quote's top is `1.2rem` (19 pixels, within 1) above the photo's bottom;
    - at `[834,1112]` and `[1440,900]`: photo and quote do not overlap sideways; the photo is left of the quote for `--left` and right of it for `--right`; the photo is 16:10 within 1 pixel; the pair is no wider than 1080 and is centred within 1 pixel; the quote and photo centres are level within 1 pixel;
    - at 1440 the gap between photo and quote is 40 pixels; at 834 it is 24.

- [ ] **Step 2: Run and see them fail.**

- [ ] **Step 3: Markup.** Delete the accusation block with its marker (178-194) and the Fragmented Memories closer with its marker (236-251). Wrap each of the five quotes; the quote's own lines do not change:

```html
    <!-- ═══════════════════════════════════════════════════════ -->
    <!-- EDITABLE IMAGE: PHOTO WITH THE SF CHRONICLE QUOTE       -->
    <!-- SAFE TO EDIT: Replace src, update alt text, edit quote  -->
    <!-- DO NOT EDIT: class names. object-position is the crop,  -->
    <!--   tuned to this photo. A new photo needs a new value.   -->
    <!-- FIND WITH: Search for "SF CHRONICLE QUOTE" or           -->
    <!--   "aln-16-side-talk"                                    -->
    <!-- ═══════════════════════════════════════════════════════ -->
    <div class="quote-pair quote-pair--right">
        <div class="quote-photo fade-in-section">
            <img src="images/aln-16-side-talk.jpg"
                 alt="Two players talking quietly, face to face"
                 width="1200" height="857"
                 style="object-position: 50% 20%;" loading="lazy">
        </div>
        <div class="testimonial testimonial--press">
            ... unchanged ...
        </div>
    </div>
```

- [ ] **Step 4: CSS.** Port the mock-up's "Photo above a quote" block and the `.quote-pair` rules in its wide-screen block from `$MOCK/build.py` into `css/images.css`, values unchanged. Delete every `.section-interlude-image` rule and the `#narrative .section-closer-image` rule, and fix the pattern C comment to describe two variants. `git rm images/aln-09-accusation.jpg`.

- [ ] **Step 5: Run and see them pass.** Structure, `quote-pairs`, `headers`, `other-pages`. Expected: all pass.

- [ ] **Step 6: Commit.**

```bash
git add -A css index.html images tests
git commit -m "Site: a photo with five of the quotes; accusation strip removed"
```

---

### Task 5: The six-step row, the object close-ups, the banner and the copy move

**Files:**
- Modify: `index.html` (224-229 region for the objects, 273-315), `css/images.css`, `tests/quick/landing-structure.spec.js`
- Create: `tests/layout/night-row.spec.js`
- Delete: `images/aln-02-newspaper.jpg`

**Interfaces:**
- Produces: classes `night`, `night__title`, `night__row`, `night__kicker`, `night__hint`, `object-row`, and a `visually-hidden` utility if `css/base.css` has none.

- [ ] **Step 1: Write the failing tests.**

```js
const STEPS = [
  ['Meet your character', 'Your identity, your relationships, your personal stakes.', 'aln-08-couch-laughing.jpg', '62% 30%'],
  ['Unlock', 'Every puzzle unlocks a piece of the past.', 'aln-18-lockbox.jpg', '50% 32%'],
  ['Scan', 'Read what it holds. Backstory. Relationships. What actually happened at that party.', 'aln-19-scan.jpg', '85% 50%'],
  ['Decide', 'Bury a memory for profit. Expose it as evidence. Trade it for leverage.', 'aln-20-whisper.jpg', '56% 50%'],
  ['The group statement', 'One story the whole room agrees on, before the police arrive.', 'aln-21-board.jpg', '64% 50%'],
  ['The morning after', 'A report on your night arrives by email.', 'aln-22-group.jpg', '50% 40%'],
];
const AFTER_ROW = [
  "Call it narrative archeology. You're digging up secrets that belong to everyone in the room.",
  "But here's the thing: you get to CHOOSE whether or not you share what you've found.",
  `The "truth" that emerges isn't always the objective truth. Instead, as you discover more about yourself and others, you are piecing together a 'truth' convincing enough to the authorities to clear YOUR name.`,
];
const ONCE = ['Every puzzle unlocks a piece of the past.', 'Backstory. Relationships. What actually happened at that party.',
              'Bury a memory for profit. Expose it as evidence. Trade it for leverage.', 'Call it narrative archeology.'];
```

  - Structure, inside `#what-exactly-is-about-last-night .content-container`, in this order: the `h2`; the "Think escape room" paragraph; `.night`; three `<p>` whose text, whitespace collapsed, equals `AFTER_ROW`; the "You don't need to be an actor" paragraph; `.inline-banner`; the closing question; the link.
  - `.night__title` reads `How the night goes`. `.night__row` has six `figure`s. Figure `n` has a number reading `n`, the title, the line in a `figcaption` with no `<p>`, and an `img` with the file, a non-empty alt, the crop, `loading="lazy"` and real sizes. Figures 2, 3 and 4 have class `loop`. The words `Repeat until time runs out` appear once, in figure 2.
  - `.night__row` has `tabindex="0"`, `role="group"` and `aria-label="How the night goes, six steps"`. Figure 2 carries visually hidden text `Steps 2 to 4 repeat until time runs out.`
  - Each string in `ONCE` occurs exactly once in the page's visible text. `CHOOSE` and `YOUR` are still inside `span.corrupt`.
  - `.inline-banner img` is `aln-23-two-players.jpg` with `aspect-ratio: 2/1` and `object-position: 50% 22%`.
  - `.object-row` is inside `.narrative-content`, straight after the memory block that ends `secure your alibi.`, and holds three `figure > img`: scanner, tokens, terminal.
  - The HTML contains none of `aln-02-newspaper`, `WHAT EXACTLY SIDE-BY-SIDE`. It contains `EDITABLE CONTENT: HOW THE NIGHT GOES` and `EDITABLE IMAGE: THREE OBJECTS`.
  - `layout/night-row.spec.js`:
    - `[375,812]`: the row scrolls sideways (`scrollWidth > clientWidth`); figures 1, 3, 6 are 84% of the row's width and the others 64%, within 2 pixels; each photo is 212 tall; the hint is visible and reads `Swipe →`;
    - `[1024,768]` and `[1199,800]`: figures 1 to 3 share a top, figures 4 to 6 share a lower one; the row does not scroll; the hint is hidden;
    - `[1200,800]` and `[1440,900]`: all six share a top; at 1440 the block is 1376 wide and centred;
    - at every size the red rule over figures 2 to 4 is unbroken: each `.loop` kicker's right edge meets the next one's left edge on the same row;
    - the hint's `::before` has `content: none`, and its left border is 0;
    - object row: three equal squares; at 1440 the row is 720 wide and centred;
    - **long line** (Review Focus 3): at 375 and 1440, replace step 5's line with itself twice over; the page still has no sideways scroll and the six photos' tops are unchanged;
    - **keyboard** (Review Focus 4): at 375, press Tab until `.night__row` has focus (fail after 60 presses), press ArrowRight three times, and the row's `scrollLeft` is greater than 0; the focused row has a visible outline.

- [ ] **Step 2: Run and see them fail.**

- [ ] **Step 3: Markup.**
  - Replace the side-by-side block and its marker (275-295) with the row under an `EDITABLE CONTENT: HOW THE NIGHT GOES` marker that says: titles and lines are safe to edit; the six steps follow `how-to-play.html`; each photo's `object-position` is tuned to it. Then the three paragraphs of `AFTER_ROW`, with `CHOOSE` and `YOUR ` in `<span class="corrupt">` as today.
  - Row markup: as `grid()` in `$MOCK/build.py`, without the yellow marker `<span class="mk">`, with the row's three accessibility attributes, real alt text and real sizes. Alt text: step 1 keeps the couch photo's alt; then "A player holding a padlocked wooden box", "Three players lean in to read a scanner screen", "One player whispers to another over their character sheets", "A player points at the evidence board while others look on", "A whole group posing after the game in front of a graffiti wall".
  - Banner: change `src`, set alt to "Two players deep in conversation, one holding a document", set `style="aspect-ratio: 2/1; object-position: 50% 22%;"`, set real sizes, and update the marker's file name and its note about what the crop preserves.
  - Objects: after the third `.memory-block`, under an `EDITABLE IMAGE: THREE OBJECTS` marker that says the files are square and need no crop value. Alt text: "A hand holding one of the memory scanners", "A player sorting memory tokens beside a scanner", "A terminal screen glowing in the dark".

- [ ] **Step 4: CSS.** Port from `$MOCK/build.py` into `css/images.css`, values unchanged: "The night in six photos", "Three object close-ups", and the row and object rules in the wide-screen blocks at 769 and 1200. Leave out everything for `.mk`. Add a focus outline for `.night__row:focus-visible`. Add `.visually-hidden` to `css/base.css` if it has no such utility. `git rm images/aln-02-newspaper.jpg`.

- [ ] **Step 5: Run and see them pass.** Structure, `night-row`, `headers`, `quote-pairs`, `other-pages`.

- [ ] **Step 6: Commit.**

```bash
git add -A css index.html images tests
git commit -m "Site: six-step photo row, object close-ups; copy moved into the steps"
```

---

### Task 6: Phone spacing, clean-up and the whole-page gates

**Files:**
- Modify: `css/components.css` (the 768 block at 740-772 and the 768 `.testimonial` rule at 623-626), `tests/quick/landing-structure.spec.js`
- Create: `tests/layout/gates.spec.js`
- Delete: `images/ALN-seatingarea.jpg`, `images/ALN-partyentry.jpg`

- [ ] **Step 1: Write the failing tests** in `layout/gates.spec.js`. `T` is `targets.json`; `today` and `mockup` below are `T.widths['<w>x<h>'].today` and `.mockup` for the size being tested.
  - **Phone, `[375,812]`:** `px <= today.px`; `widgetPx <= today.widgetPx`; `firstPx / 812 <= 1.3`; `share >= 0.20`.
  - **Every size in `WIDTHS`:** `px` within 1% of `mockup.px`; no sideways scroll.
  - **Arrows:** at 360, 375, 390 and 414 wide, `arrowGaps()` gives 12 or more for both kinds.
  - **Weight:** the files named by `<img src="images/...">` in `index.html` total no more than 2,700 KB; every one of those `<img>` has `loading="lazy"`.
  - **Analytics:** the ten `reach_` names, collected as in Task 1, equal `T.reach`. The analytics block and the JSON-LD block in `index.html` are each identical to the same block in `git show main:index.html`.
  - **Anchors:** at 375 and 1440, each of the three links lands within 4 pixels of `T.anchors`.
  - **Reveal:** at 1440, without `prepare`, a `.quote-photo` below the screen has opacity 0; scroll it into view, wait 1.2 seconds, opacity is 1.
  - **Layout shift:** at 375, sum `layout-shift` entries without recent input while loading and then scrolling to the bottom in 600-pixel steps; the total is under 0.1.
  - **Slow or failed photos** (Review Focus 1): with `**/images/aln-*` aborted, `px` at 375 and at 1440 equals the normal `px` exactly.
  - **Reduced motion** (Review Focus 5): with `reducedMotion: 'reduce'`, scroll to each `.quote-photo`, `.object-row` and `.night` in turn, wait 1.2 seconds, and each has opacity 1.
  - Structure spec gains: `css/layout.css` contains neither `ALN-seatingarea` nor `ALN-partyentry`; neither file exists.

- [ ] **Step 2: Run and see them fail.** Expected failures: the phone length, the arrow gaps or both; the two background files still exist. Anything else failing here is a defect in an earlier task: fix it there.

- [ ] **Step 3: CSS**, all inside `@media (max-width: 768px)` in `css/components.css`. `how-to-play.html` uses `.faq-grid`, `.faq-item` and `.faq-question`, so each rule is scoped to an ancestor only the landing page has:

  | Selector | Declarations |
  |---|---|
  | `.faq-section .faq-grid` | `gap: 0.8rem; margin-top: 1.5rem;` |
  | `.faq-section .faq-item` | `padding: 1.1rem 2.5rem 1.1rem 1.2rem;` |
  | `.faq-section .faq-question` | `font-size: 1.35rem; margin-bottom: 0;` |
  | `.creators .personnel-file` | `padding: 1.6rem 2.5rem 1.6rem 1.4rem; margin-bottom: 1rem;` |
  | `.testimonial` (existing rule, only this page uses it) | `margin: 2.5rem 1rem;` |

  The 2.5rem on the right is the arrow's room. Keep the comments that say so.

- [ ] **Step 4: Delete the two unused backgrounds.** First search the whole repo, the Apps Script files included, for `ALN-seatingarea` and `ALN-partyentry`. Expected hits: docs, and `press.html` pointing at `images/press/`, which is a different file. If anything else points at `images/ALN-seatingarea.jpg` or `images/ALN-partyentry.jpg`, keep that file and say so in the commit. Otherwise `git rm` both.

- [ ] **Step 5: Run everything.** `npm run test:quick` and `npm run test:layout`. Expected: all pass. If a wide length misses its 1% by a hair, find the rule that differs from `$MOCK/build.py`; do not widen the tolerance.

- [ ] **Step 6: Commit.**

```bash
git add -A css images tests
git commit -m "Site: tighter phone spacing pays for the photos; unused backgrounds removed"
```

---

### Task 7: Docs

**Files:**
- Modify: `CLAUDE.md`, `docs/CONTENT_GUIDE.md`, `docs/QUICKSTART_CONTENT_EDITORS.md`, `docs/COMMENT_MARKERS_TEST.md`, `docs/superpowers/specs/2026-04-06-image-integration-design.md`, `tests/README.md`

- [ ] **Step 1: `CLAUDE.md`.**
  - "Image Treatment Patterns": add the photo header (with its four inline values and the rule that the fade is solid behind the heading: 62 pixels on a phone, 88 on wide screens), the photo with a quote, the object row and the six-step row. Say the interlude strip is gone. Point at the new spec.
  - "Background Images Are in CSS, Not HTML": rewrite. No section of the landing page has a background photo any more; `how-to-play.html` still sets its own inline. Remove the list of six.
  - "`.explanation-section p` Cascade Inheritance": add the six-step row as a second example, with the hint's override.
  - "Testing Locally": say the Playwright suite serves pages with the analytics tag and the widget stripped, and that a bare `python -m http.server` load of `index.html` sends a page view. Add `npm run test:layout`.
  - Where it describes the pre-commit hook: say the hook is opt-in per checkout (`git config core.hooksPath .githooks`) and does nothing until `tidy` is installed.
- [ ] **Step 2: Content docs.** In `docs/CONTENT_GUIDE.md` and `docs/QUICKSTART_CONTENT_EDITORS.md`, replace what they say about photos and backgrounds on the landing page with: how to find each new marker, what the header's four values mean, and that the six steps' words are edited in place. In `docs/COMMENT_MARKERS_TEST.md`, list the eleven new markers and drop the three removed ones.
- [ ] **Step 3: Pointers.** One line at the top of the April image spec: superseded in part by `2026-11-29-landing-photo-upgrade-design.md`. In `tests/README.md`: the `layout` mode, the stripped-pages fixture, and how `targets.json` was recorded.
- [ ] **Step 4: Check.** Search the docs for `ALN-seatingarea`, `ALN-partyentry`, `aln-02-newspaper`, `aln-09-accusation`, `section-interlude-image` and `party-overlay`. Each remaining mention must be history, clearly marked as such. Run `npm run test:quick` once more.
- [ ] **Step 5: Commit.**

```bash
git add CLAUDE.md docs tests/README.md
git commit -m "Docs: landing photo patterns, markers and how the page is tested"
```

---

## After the tasks

These are not build steps. They need Max.

1. **Whole-branch review.** One fresh reviewer reads the branch against the spec.
2. **Max's desktop review, the spec's last gate.** Serve the branch with the analytics tag and the widget stripped and give Max the address. He looks at it full size on his own screens: the sharpness of the four headers and the two strips, each header's crop, the photos beside the quotes, the six-step row. If the headers look soft, re-make those four at 2048 wide, raise the weight limit in `landing-files.spec.js` to 3,000 KB, and re-run.
3. **Merge and push, only when Max says.** Before pushing, check `git log origin/main..main` for other work riding along.
4. **After the site updates:** force-refresh the live page, run Lighthouse on a phone profile in Chrome (first contentful paint under 1.5 seconds, largest under 2.5, layout shift under 0.1), and watch GA4 Realtime for the `reach_` events arriving under their old names. Lighthouse needs Chrome's own tools, so it is not one of the automated checks; the layout-shift test in Task 6 covers the part of it this change can break.

## Not in this plan

- Switching the pre-commit hook on. It would also run on commits of published report pages, so it is Max's call.
- Installing `tidy`. `checkStructure` stands in.
