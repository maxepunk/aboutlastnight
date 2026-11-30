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

# 4. Run comprehensive tests (pre-deployment)
npm run test:comprehensive

# 5. Run the landing page layout gates
npm run test:layout
```

## Architecture

**Three modes:**

- **Quick tests**: Fast pre-commit validation with mocked backends
- **Comprehensive tests** (1-2min): Full pre-deployment validation with real integration
- **Layout tests**: The landing page measured at many screen sizes and judged against recorded baselines

```
tests/
├── quick/                  # Pre-commit tests
│   ├── forms-submit.spec.js
│   ├── playtest-capacity.spec.js
│   ├── critical-elements.spec.js
│   ├── bench.spec.js
│   ├── landing-files.spec.js
│   └── landing-structure.spec.js
├── comprehensive/          # Pre-deployment tests (1-2min)
│   ├── forms-integration.spec.js
│   ├── playtest-system.spec.js
│   ├── form-recovery.spec.js
│   ├── interactions.spec.js
│   └── performance.spec.js
├── layout/                 # Landing page layout gates
│   ├── gates.spec.js
│   ├── headers.spec.js
│   ├── quote-pairs.spec.js
│   ├── night-row.spec.js
│   ├── other-pages.spec.js
│   ├── record.spec.js      # records the baselines, skipped unless RECORD=1
│   ├── targets.json        # recorded baselines (tracked)
│   └── baseline/           # other pages' fingerprints (git-ignored, local)
└── utils/                  # Shared utilities
    ├── fixtures.js         # the suite's test and expect; strips pages
    ├── strip.js
    ├── landing-measure.js
    ├── landing-photos.js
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
- ✅ The page stripper and the HTML structure check (`checkStructure`, which stands in for `tidy`)
- ✅ Landing page photo files: sizes, no camera data, total weight
- ✅ Landing page structure: photo headers, their markers, the top-level sections in order

**Speed:** about 20 seconds
**Backend:** Mocked Google Apps Script responses
**Server:** Local (auto-started)

```bash
npm run test:quick
```

### Comprehensive Mode (Pre-deployment)

**When to use:** Before pushing to main, before major deployments

**What it tests:**
- ✅ Real Google Apps Script integration
- ✅ Form submissions write to Google Sheets
- ✅ Confirmation emails send
- ✅ Playtest capacity system (multi-date, waitlist)
- ✅ Form recovery from localStorage
- ✅ Interactive elements (accordions, sticky header)
- ✅ Performance targets (Lighthouse audits)

**Speed:** 1-2 minutes
**Backend:** Real Google Apps Script endpoints (test deployment)
**Server:** Local or production GitHub Pages

```bash
npm run test:comprehensive
```

### Layout Mode (Landing page changes)

**When to use:** After any change to the landing page's layout, photos or spacing, and before pushing it

**What it tests:**
- ✅ Phone page no longer than the recorded "before" page, and the booking widget no lower
- ✅ Page length within 1% of the design mock-up at every width; no sideways scroll
- ✅ Heading contrast over the four photo headers (3.3:1 or better)
- ✅ The photos with quotes, the six-step row and the object row at phone, tablet and desktop widths
- ✅ FAQ and Who We Are text clear of the arrows; photo weight and lazy loading
- ✅ The ten `reach_` analytics event names, the analytics tag, the JSON-LD block, and where `#book`, `#faq` and `#submit-evidence` land
- ✅ Scroll fade-ins, reduced motion, layout shift, and the page length when photos fail to load
- ✅ `how-to-play.html` and `press.html` unchanged, element by element

**Backend:** Mocked (same defaults as quick mode)
**Server:** Local (auto-started)

```bash
npm run test:layout
npm run test:layout -- headers     # one spec file
```

`gates.spec.js` compares the analytics tag and the JSON-LD block with `index.html` at `git merge-base HEAD main`, so it needs a local `main` branch.

#### The baselines

`layout/targets.json` (tracked) holds, for each screen size, two measurements of the landing page: `today`, the page before the 2026-11-29 photo upgrade, and `mockup`, the design's mock-up. It also holds the ten `reach_` event names and where the three in-page links landed. Both were recorded on 2026-11-29: `today` from `index.html` before the photo change was built, `mockup` from `.superpowers/brainstorm/image-upgrade/phone.html`. The gates judge the page against these numbers.

`layout/baseline/fingerprints.json` (git-ignored, local to the machine that recorded it) holds every element's position and key styles on `how-to-play.html` and `press.html`. `other-pages.spec.js` fails on a checkout that does not have it.

`record.spec.js` writes both. It is skipped unless `RECORD=1` is set:

```bash
# PowerShell
$env:RECORD=1; npm run test:layout -- record
# bash
RECORD=1 npm run test:layout -- record
```

- It needs the mock-up's server on port 8010, started from the main checkout: `python .superpowers/brainstorm/image-upgrade/serve.py`. That folder is not in git.
- **Re-recording replaces "before" with "now".** `today` is measured from the current `index.html`, so after a re-record the phone gates compare the page with itself as it is, not with the page before the photo upgrade. Re-record only when you mean to move the baseline.
- An existing `fingerprints.json` is kept unless `RECORD_FINGERPRINTS=1` is set too, so a re-record cannot replace the other pages' "before" state by accident. Set it only when a change to those pages is intended.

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

1. Create `.spec.js` file in `quick/`, `comprehensive/` or `layout/`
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
| `bench.spec.js` | Page stripper, structure check, JPEG reader | |
| `landing-files.spec.js` | Landing photo sizes, camera data, weight | |
| `landing-structure.spec.js` | Photo headers, markers, section order, HTML structure | |

### Layout Tests (Landing page changes)

| Test File | Purpose |
|-----------|---------|
| `gates.spec.js` | Page length, first photo, photo share, arrows, weight, analytics, anchors, motion, layout shift |
| `headers.spec.js` | Photo header heights, full width, heading contrast, plain section backgrounds |
| `quote-pairs.spec.js` | Photos with quotes, phone and wide |
| `night-row.spec.js` | The six-step row and the object row |
| `other-pages.spec.js` | `how-to-play.html` and `press.html` unchanged |
| `record.spec.js` | Records `targets.json` and the fingerprints (`RECORD=1` only) |

### Comprehensive Tests (Pre-deployment)

| Test File | Purpose | Speed |
|-----------|---------|-------|
| `forms-integration.spec.js` | Real backend integration | ~20s |
| `playtest-system.spec.js` | Full capacity system | ~15s |
| `form-recovery.spec.js` | localStorage recovery | ~15s |
| `interactions.spec.js` | UI interactions | ~10s |
| `performance.spec.js` | Lighthouse audits | ~20s |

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
