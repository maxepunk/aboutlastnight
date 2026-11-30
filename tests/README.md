# About Last Night - Test Suite

Automated test suite for regression prevention and pre-deployment validation.

## Quick Start

```bash
# 1. Install dependencies (one-time setup)
cd tests
npm install

# 2. Install Chromium browser (one-time setup)
npx playwright install chromium

# 3. Run quick tests (pre-commit)
npm run test:quick

# 4. Run the landing page layout gates
npm run test:layout

# 5. Run the record of the approved landing photo upgrade
npm run test:acceptance
```

## Architecture

**Three modes with specs, split by what they hold:**

- **Quick tests**: fast checks before every commit, with mocked backends. They hold whatever the words and photos are.
- **Layout tests**: the landing page measured at many screen sizes. They also hold whatever the words and photos are: they check how the page lays out, not what it says or how long it is.
- **Acceptance tests**: the record of the landing photo upgrade as it was approved on 2026-11-29. They pin its words, file names, crops and page lengths. A failure here means the page is no longer the approved build, not by itself that it is broken.

The split exists so a content editor's change never turns the suite red. Rewording an alt text, a quote or a step's line, or adding an FAQ item, passes quick and layout; only acceptance notices.

**The one exception** is the layout test "the hero and the booking bar take the same space before and after the fonts arrive" (`layout/gates.spec.js`). It loads the page with Google's font files blocked, so the hero and the bar draw in the stand-in fonts from `css/fonts.css`, then with the fonts, and checks that every top and height matches within 2 pixels. Those stand-ins are tuned to the hero's and the bar's words, so a change to the words, a font or a size in the hero or the booking bar can fail it. A failure means the page will jump on load again. The fix is to re-tune that face's `size-adjust` in `css/fonts.css` and recompute its two overrides, which are worked out from it. That is a developer's job; the method is in `docs/superpowers/specs/2026-11-29-landing-page-jumps-design.md`.

**No comprehensive specs exist.** `npm run test:comprehensive` and its settings in `playwright.config.js` are there for a pre-deployment mode against the real backends, but the `comprehensive/` folder has never been written, so the command finds no tests.

```
tests/
├── quick/                  # Before every commit; holds whatever the content is
│   ├── forms-submit.spec.js
│   ├── playtest-capacity.spec.js
│   ├── critical-elements.spec.js
│   ├── bench.spec.js
│   ├── landing-files.spec.js
│   ├── landing-structure.spec.js
│   ├── text-contrast.spec.js
│   └── landing-analytics-tag.txt   # the analytics tag, as it must stay
├── layout/                 # Landing page layout gates; hold whatever the content is
│   ├── gates.spec.js
│   ├── headers.spec.js
│   ├── quote-pairs.spec.js
│   ├── night-row.spec.js
│   ├── other-pages.spec.js # also records the fingerprints, with RECORD_FINGERPRINTS=1
│   ├── record.spec.js      # records targets.json, skipped unless RECORD=1
│   ├── targets.json        # recorded baselines (tracked)
│   └── baseline/           # other pages' fingerprints (git-ignored, local)
├── acceptance/             # The approved 2026-11-29 build: words, files, crops, lengths
│   ├── landing-content.spec.js
│   ├── landing-files.spec.js
│   ├── landing-lengths.spec.js
│   └── landing-photos.js   # the approved photos and their size rules
└── utils/                  # Shared utilities
    ├── fixtures.js         # the suite's test and expect; strips pages
    ├── strip.js
    ├── served-markup.js    # read index.html as written, not as the live page
    ├── landing-measure.js
    ├── html-structure.js
    ├── jpeg-info.js
    ├── mock-backends.js
    ├── server.js
    └── test-helpers.js
```

## Pages Are Served Stripped

Opening the real pages on `localhost` sends a page view to GA4, and the booking widget sends one too. So every spec imports `test` and `expect` from `utils/fixtures.js`, never from `@playwright/test`:

```js
const { test, expect } = require('../utils/fixtures');
```

The fixture runs for every test. Each page the browser opens (a document whose path ends in `.html` or `/`) is fetched, passed through `stripAnalytics` and `replaceWidget` from `utils/strip.js`, and served with the analytics tag removed and the widget, its scroll guard and the `#book` anchor replaced by the anchor and an empty 800px box with the widget's id (`#otcContainer`). Either function throws if the page does not look as it expects, so a changed tag or embed fails loudly instead of slipping through. Requests to Google's analytics hosts are blocked as a second guard. A local file that fails to load fails the test, because the page would be measured without its CSS or scripts.

## Test Modes

### Quick Mode (Pre-commit)

**When to use:** Before every commit. The pre-commit hook runs it only in the cases listed under "Pre-commit Hook Integration", so run it by hand otherwise.

**What it tests:**
- ✅ Forms submit with mocked backends
- ✅ Playtest spot counter displays correctly
- ✅ Date selection and capacity badges work
- ✅ Critical elements exist (forms, buttons, sections)
- ✅ No JavaScript console errors
- ✅ Comment markers intact (content editor navigation)
- ✅ The page stripper, the JPEG reader and the HTML structure check (`checkStructure`, which stands in for `tidy`)
- ✅ Every photo the landing page names exists and carries no camera data (no EXIF, XMP or IPTC) and no colour profile but sRGB
- ✅ Landing page structure: the top-level sections in order (the `reach_` event names depend on it), every photo pattern directly under its comment marker, every photo in those patterns with alt text, lazy loading and its file's real `width` and `height`, the six-step row's numbering and accessibility wiring, the booking bar not sticking in print, the head's Google Fonts link at the same address as the `@import` in `css/base.css` and before it, and the analytics tag byte for byte against `quick/landing-analytics-tag.txt`

**Speed:** about 20 seconds
**Backend:** Mocked Google Apps Script responses
**Server:** Local (auto-started)

```bash
npm run test:quick
```

### Layout Mode (Landing page changes)

**When to use:** After any change to the landing page's layout, photos, spacing or CSS, and before pushing it

**What it tests** (whatever the words and photos are):
- ✅ Heading contrast over the photo headers (3.3:1 or better), each header full width and as tall as its own `--h` (up to 768 wide) or `--h-wide` (from 769)
- ✅ No sideways scroll at any width; the sections that had a dimmed photo behind them on the plain page colour
- ✅ The photos with quotes on the side their class names, the six-step row (geometry, titles on one line from 1200, the red rule ending at step 4, a long line, the keyboard and its focus ring) and the object row, at phone, tablet and desktop widths
- ✅ FAQ and Who We Are text clear of the arrows; the photo budget (`PHOTO_BUDGET_KB` in `utils/landing-measure.js`) and lazy loading
- ✅ The ten `reach_` analytics event names
- ✅ The booking bar: nothing below it moves when it sticks to the top, it stays above what it scrolls over, and its targets land 16px below it: `#book` when a booking link is tapped, `#book` and `#submit-evidence` when the page is opened on the link, and `#book` when the booking widget asks to be scrolled to (`#faq`, opened on the link, lands at 16px or no worse than before)
- ✅ Scroll fade-ins, reduced motion, the page length when photos fail to load
- ✅ The hero and the bar before the fonts arrive: at every size in the test's own list (phones from 360 to 440 wide, iPads on their end, laptops and desktops), every top and height matches within 2px with Google's font files blocked and loaded; the test first checks that the block worked and a stand-in was drawn. A second test checks that the stand-ins drawn at full size (a browser without `size-adjust`) lay the hero out as no `css/fonts.css` at all
- ✅ Layout shift at 375 by 812: 0.03 or less at load with the fonts late, every source in the hero or the booking bar; 0.05 or less for a whole scroll to the bottom with fonts and photos late; scrolling adds none with photos arriving late, and a control in the same spec shows a late photo with no size would be caught
- ✅ `how-to-play.html` and `press.html` unchanged, element by element (skipped without the fingerprints file, see below)

**Backend:** Mocked (same defaults as quick mode)
**Server:** Local (auto-started)
**Network:** needed. The page's two web fonts come from Google Fonts, and without them every length and line break is different, so `prepare()` throws "web fonts did not load" when either is missing.

```bash
npm run test:layout
npm run test:layout -- headers     # one spec file
```

### Acceptance Mode (the approved build)

**When to use:** To confirm the landing page is still the build approved on 2026-11-29, for example before a review of that work. It is not run by the pre-commit hook.

**What it tests:** the approved alt texts, file names and crops; step titles and lines, the row's title, the paragraphs after the row, the sentences that must appear once, the closing question and the link text; the order of "What exactly is 'About Last Night...'?"; which quote each pair holds and the left, right, left, right, left order; the marker names; the header heights as numbers; each photo file's size rule; page length and widget start against `today` at the five phone sizes and within 1% of `mockup` at every width; the first photo and the photo share at 375; and the JSON-LD block unchanged from `git merge-base HEAD main` (so it needs a local `main` branch).

**Settings, server, network:** the same as layout mode.

```bash
npm run test:acceptance
```

#### When the page's content changes on purpose

Quick and layout still pass. Acceptance fails, naming what changed ("aln-11-laugh.jpg alt text", "step 6 line", "the elements in order", "page length"). That is expected: update the value in the acceptance spec, or delete the test if it no longer means anything. Never re-record `targets.json` to make it pass (see below).

### Comprehensive Mode

No comprehensive specs exist. The mode's settings (real backends, a visible browser, retries) are in `playwright.config.js` and `npm run test:comprehensive` runs it, but there is no `comprehensive/` folder, so it finds no tests.

#### The baselines

`layout/targets.json` (tracked) holds, for each screen size, two measurements of the landing page: `today`, the page before the 2026-11-29 photo upgrade, and `mockup`, the design's mock-up. It also holds the ten `reach_` event names and where the three in-page links landed. Both were recorded on 2026-11-29: `today` from `index.html` before the photo change was built, `mockup` from `.superpowers/brainstorm/image-upgrade/phone.html`. The page as it was before no longer exists, so `today` cannot be recorded again.

`record.spec.js` writes `targets.json`. It is skipped unless `RECORD=1` is set:

```bash
# PowerShell
$env:RECORD=1; npm run test:layout -- record
# bash
RECORD=1 npm run test:layout -- record
```

- **Recording `today` after the page has changed makes "today" mean the changed page**, and every check against it then compares the page with itself. Record only on a checkout of the page you mean to be "before".
- `mockup` is measured from the mock-up's server on port 8010, started from the main checkout: `python .superpowers/brainstorm/image-upgrade/serve.py` (that folder is not in git). When nothing answers there, the stored `mockup` values are kept and the output says so.
- The file is written only after the record's own checks pass.

#### The other pages' fingerprints

`layout/baseline/fingerprints.json` (git-ignored, local to the machine that made it) holds every element's position and key styles on `how-to-play.html` and `press.html`, as they were before a change. Without it, the four `other-pages.spec.js` tests skip and say so.

**Before a CSS change that might reach those pages** (anything in `base.css`, `layout.css`, `components.css` or `animations.css`), make the file first, on the checkout as it is before your change:

```bash
# PowerShell
$env:RECORD_FINGERPRINTS=1; npm run test:layout -- other-pages
# bash
RECORD_FINGERPRINTS=1 npm run test:layout -- other-pages
```

That records the fingerprints and nothing else, needs no mock-up, and replaces any file already there. Then make the change and run `npm run test:layout -- other-pages` without the switch: a difference names the first element that moved. Do not record the file after the change, or "before" becomes the changed pages.

## Pre-commit Hook Integration

The hook in `.githooks/pre-commit` is not installed by default. Once it is switched on (see below), it runs only when the commit stages an `.html` file, and then:

1. **HTML validation** - Validates each staged HTML file with `tidy`. If `tidy` is not installed, the hook prints a warning and lets the commit through without running anything else.
2. **Quick tests** - Runs `npm run test:quick`, only if `tests/node_modules` exists

If either fails, the commit is blocked.

**To skip (emergency only):**
```bash
git commit --no-verify
```

**To enable hook (if not already active):**
```bash
git config core.hooksPath .githooks
```

## Configuration

Copy `.env.example` to `.env` and customize:

```bash
cp .env.example .env
```

**Quick mode defaults:**
```env
TEST_MODE=quick
BASE_URL=http://localhost:8000
USE_LOCAL_SERVER=true
MOCK_BACKENDS=true
```

**Comprehensive mode defaults:**
```env
TEST_MODE=comprehensive
BASE_URL=https://aboutlastnightgame.com
USE_LOCAL_SERVER=false
MOCK_BACKENDS=false
```

## Running Specific Tests

```bash
# Run only playtest capacity tests
npx playwright test playtest-capacity

# Run only forms tests
npx playwright test forms

# Run tests in watch mode (re-run on file change)
npm run test:watch

# Run with visible browser (debugging)
HEADLESS=false npm run test:quick
```

## Test Reports

After running tests, view HTML report:

```bash
npx playwright show-report test-results/html
```

## Troubleshooting

### "Tests not installed" warning during commit

```bash
cd tests && npm install
```

### "Chromium not installed" error

```bash
npx playwright install chromium
```

### Tests timeout or fail to start server

In quick and layout mode Playwright starts a Python server on port 8000 from the project root (`webServer` in `playwright.config.js`). On Windows it is not plain `python -m http.server`: that server refuses connections once 5 are waiting, parallel workers hit that, and pages load without some of their CSS. The Windows command runs the same server with a longer queue (128). If you start a server yourself for the tests, use the command from `playwright.config.js`. A running server on port 8000 is reused.

Check if port 8000 is already in use:
```bash
lsof -i :8000
# Kill process if needed
kill -9 <PID>
```

### Mock backends not working

Ensure `MOCK_BACKENDS=true` in `.env` or environment variables.

### Comprehensive tests fail against production

1. Verify Google Apps Script endpoints are correct in `.env`
2. Test endpoints manually with curl:
```bash
curl -L https://script.google.com/macros/s/YOUR_ID/exec
```

### Browser doesn't open in comprehensive mode

Set `headless: false` in `playwright.config.js` or run with:
```bash
HEADLESS=false npm run test:comprehensive
```

## Maintenance

### Adding new tests

1. Create `.spec.js` file in `quick/` or `layout/` if it must hold whatever the words and photos are, or in `acceptance/` if it pins a value of an approved build. Say which at the top of the file.
2. Import `test` and `expect` from `utils/fixtures.js`, not from `@playwright/test`, so the page is served stripped
3. Use helpers from `utils/test-helpers.js` for consistency; landing page measurements are in `utils/landing-measure.js`
4. Run tests locally to verify they pass
5. Commit (pre-commit hook will validate)

### Updating selectors

If HTML structure changes, update selectors in `utils/test-helpers.js`:
- `INDEX_SELECTORS` for index.html
- `PLAYTEST_SELECTORS` for playtest.html

### Testing Google Apps Script changes

1. Deploy test version of script to separate endpoint
2. Update `.env` with test endpoint URL
3. Run comprehensive tests with `MOCK_BACKENDS=false`

## CI/CD (Future)

To integrate with GitHub Actions, add workflow file:

```yaml
name: Tests
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
      - run: cd tests && npm install
      - run: npx playwright install chromium
      - run: npm run test:comprehensive
```

## Test Coverage

### Quick Tests (Pre-commit)

| Test File | Purpose | Speed |
|-----------|---------|-------|
| `forms-submit.spec.js` | Form validation & submission | ~3s |
| `playtest-capacity.spec.js` | Spot counter & date selection | ~3s |
| `critical-elements.spec.js` | Element existence & JS errors | ~2s |
| `bench.spec.js` | Page stripper, structure check, JPEG reader (EXIF, XMP, IPTC) | |
| `landing-files.spec.js` | Every photo the page names exists, no camera data, sRGB | |
| `landing-structure.spec.js` | Section order, HTML structure, markers, photo attributes, the row's wiring, the booking bar in print, the analytics tag | |
| `text-contrast.spec.js` | The red prompt lines, the red links inside sentences and the footer's links are 4.5 to 1 or better against the dark page, on `index.html` and `how-to-play.html` | |

### Layout Tests (Landing page changes)

| Test File | Purpose |
|-----------|---------|
| `gates.spec.js` | Sideways scroll, arrows, photo budget, `reach_` names, the booking bar and where links land, the hero and the bar before and after the fonts arrive, motion, layout shift, failed photos |
| `headers.spec.js` | Photo header heights from their markup, full width, heading contrast, plain section backgrounds |
| `quote-pairs.spec.js` | Photos with quotes, phone and wide |
| `night-row.spec.js` | The six-step row and the object row |
| `other-pages.spec.js` | `how-to-play.html` and `press.html` unchanged; records the fingerprints (`RECORD_FINGERPRINTS=1` only) |
| `record.spec.js` | Records `targets.json` (`RECORD=1` only) |

### Acceptance Tests (the approved 2026-11-29 build)

| Test File | Purpose |
|-----------|---------|
| `landing-content.spec.js` | Alt texts, file names, crops, words, order, markers, removed blocks, JSON-LD |
| `landing-files.spec.js` | Each approved photo's size rule; the flashlights photo at 1600 by 1200 |
| `landing-lengths.spec.js` | Header heights, page lengths against `today` and `mockup`, first photo, photo share |

## Related Documentation

- [CLAUDE.md](../CLAUDE.md) - Project architecture and dev guidelines
- [DEPLOYMENT.md](../docs/DEPLOYMENT.md) - Deployment procedures
- [.githooks/pre-commit](../.githooks/pre-commit) - Pre-commit hook implementation

## Support

For issues or questions:
- Check this README troubleshooting section
- Review test output in terminal
- Open HTML report: `npx playwright show-report`
- Check browser console in visible mode
# Test Suite Integration Complete
