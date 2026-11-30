# Landing page jumps implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stop the landing page moving under the visitor when the booking bar pins and when the web fonts arrive.

**Architecture:** The booking bar sticks with the browser's own `position: sticky`, which keeps its space in the page, so the script that pinned it and the maths that allowed for its jump go. The hero and the bar get stand-in fonts scaled to the web fonts' widths, and the page head asks for the fonts directly.

**Tech Stack:** HTML, CSS, vanilla JavaScript. Playwright tests under `tests/` (already installed in this worktree).

**Spec:** `docs/superpowers/specs/2026-11-29-landing-page-jumps-design.md`

## Global constraints

- Zero dependencies for the site: no packages, no build step. The only outside host is Google Fonts.
- The loaded page looks the same. `npm --prefix tests run test:acceptance` passes with no edit to any expected value. Page lengths in `tests/layout/targets.json` stay as they are. Never run with `RECORD=1` or `RECORD_FINGERPRINTS=1`.
- The other pages do not change: the other-pages fingerprint tests in layout mode pass untouched.
- In `index.html`, nothing between content comment markers changes. The Google tag block and the booking widget block stay byte for byte.
- No hard-coded `fonts.gstatic.com` address anywhere in the site.
- Anything that loads a page goes through the test fixture (`tests/utils/fixtures.js`). Never open `index.html` through a plain local server: it sends a page view to GA4.
- Tests use the fixture's own `page`. Never make a browser context or page of your own (`browser.newContext()`, `browser.newPage()`): the fixture strips analytics from its own context only.
- Work only inside this worktree. Scratch files go under `.superpowers/` (git-ignored).
- Git: plain, separate commands. Stage files by name. Never commit `.claude/launch.json`. Never `--no-verify`. No bare `git stash`. No push. Leave `main` alone.
- Comments and docs: plain words, sentence case, no em dashes.
- If a gate cannot be met, stop and report the numbers. Do not loosen a test to pass it.

## Seats

| Seat | Model | Why |
|---|---|---|
| Task 1 builder | Opus 5.5, default effort | Changes the path to the booking widget; a mistake reaches every visitor |
| Task 2 builder | Opus 5.5, default effort | Tuning by measurement, with judgement about when it is good enough |
| Task reviewers | Opus 5.5, default effort | Never weaker than the builder |
| Whole-change review | Fable 5.2, default effort | Reads both fixes against the photo layout |

## Review focus

Each line has its test in the task that owns the code.

1. **Scrolling back up past the hero.** The bar returns to its place under the hero and nothing jumps. (Task 1, test 1.)
2. **The screen changes size while the bar is pinned** (a phone turned on its side). The bar stays at the top and a booking link still lands 16px below it. (Task 1, test 4.)
3. **Reduced motion.** The bar still sticks and nothing below moves. (Task 1, test 1 runs a second time with reduced motion.)
4. **Print.** The bar is `position: static`, as today. (Task 1, test 5.)
5. **The fonts never arrive** (Google Fonts blocked or down). The hero keeps its two-line title and its size at 375 wide. (Task 2, test 2: its blocked state is this case.)

Not testable here, so named only: a device with neither Arial nor Roboto falls back to plain `sans-serif` and behaves as today.

---

### Task 1: The booking bar keeps its place

**Files:**
- Modify: `css/layout.css` (the `.booking-bar` rule), `css/components.css` (the `.booking-bar.sticky` rule), `css/animations.css` (the reduced-motion list that names `.booking-bar.sticky`)
- Modify: `js/interactions.js` (the comment and `anchorScrollTop()` at the top, `initStickyHeader()` and its call)
- Modify: `tests/utils/landing-measure.js` (`prepare()` and `measure()` handle the `.sticky` class)
- Modify: `CLAUDE.md` ("Booking Links and Where They Land"), `tests/README.md` and `docs/superpowers/specs/2026-11-29-landing-photo-upgrade-design.md` where they describe the bar leaving the page flow
- Test: `tests/layout/gates.spec.js`, and a quick spec for test 5

**Interfaces:**
- Consumes: `open(page, path, [w, h])`, `anchorLandings(page)`, `ANCHORS` from `tests/utils/landing-measure.js`; `T.anchors` (today's landings) in `tests/layout/gates.spec.js`.
- Produces: no `.sticky` class anywhere. `anchorScrollTop(target)` keeps its name and return (a scroll position in pixels). In `gates.spec.js`, `shiftAddedWhileScrolling(page, beforeScroll)` no longer adds a style tag. Task 2 uses it as it stands.

- [ ] **Step 1: Write the tests** in `tests/layout/gates.spec.js`

Test 1, `nothing below the booking bar moves when it pins`, at `[375, 812]` and `[1440, 900]`, then both again with `page.emulateMedia({ reducedMotion: 'reduce' })`:
  - `open()` the page. `heroBottom` is `.hero`'s `offsetTop + offsetHeight`.
  - Scroll to `heroBottom` (instant), wait 300ms, read the top of `.party-scene`. Scroll to `heroBottom + 2`, wait 600ms, read it again. The difference is 2, within 0.5.
  - The bar's top is 0, within 0.5.
  - Scroll to `heroBottom + 1500`, wait 300ms. The bar's top is 0, and `document.elementFromPoint` at the bar's centre is inside `#booking-bar`.
  - Scroll to 0, wait 600ms. The bar's top equals `heroBottom`, within 1.

Test 2, replacing `in-page links land where they do today`, named `links that open the page land 16px below the bar`: from `anchorLandings(page)`, at 375 and 1440, `#book` and `#submit-evidence` are within 2 of 16. `#faq` is within 2 of 16 or within 12 of `T.anchors[w]['#faq']`.

Test 3, `a tapped booking link lands 16px below the bar`, at `[375, 812]` and `[1440, 900]`: load the page with no `prepare()`, click `.hero a[href="#book"]`, wait until `scrollY` has not changed for 500ms (give up at 8s). The gap between `.booking-bar`'s bottom and `#book`'s top is within 2 of 16.

Test 4, `the booking widget's own scroll request lands 16px below the bar, also after the screen turns`: at `[375, 812]`, scroll to `heroBottom + 1500`, set the viewport to `[812, 375]`, wait 300ms. The bar's top is 0. Call `scrollToBookingWidget()` in the page, wait for the scroll to stop as in test 3. The gap is within 2 of 16.

Test 5, in a quick spec beside the other landing page checks, `the booking bar does not stick in print`: with `page.emulateMedia({ media: 'print' })` the bar's computed `position` is `static`.

In `shiftAddedWhileScrolling()`, delete the `addStyleTag` line and its comment. Rename its test to `scrolling adds no layout shift when photos arrive late`. Bring the comment block above the shift tests up to date for the bar.

- [ ] **Step 2: Run them**

Run: `npm --prefix tests run test:layout -- gates`
Expected: test 1 fails (the difference is about 196 at 375 and 102 at 1440). `scrolling adds no layout shift when photos arrive late` fails. Tests 2 to 4 may pass already; they guard the rewrite.

- [ ] **Step 3: The bar sticks by CSS**

In `css/layout.css`, `.booking-bar` is `position: sticky; top: 0; z-index: 1000`. Remove the later `position: relative` and the old `z-index: 90`. Delete the `.booking-bar.sticky` rule in `css/components.css` and take `.booking-bar.sticky` out of the reduced-motion list in `css/animations.css`. Keep `@keyframes slideDown`: another rule uses it. Keep the print rule.

- [ ] **Step 4: The script stops pinning**

In `js/interactions.js`, delete `initStickyHeader()` and its call. Rewrite `anchorScrollTop(target)` to this rule: the target's page top, less 16; and less the bar's height as well when the target comes after the bar in the page (its page top is at or past the hero's bottom plus the bar's height). Never below 0. Read the hero's bottom from `.hero`, not from the bar: a stuck bar reports its stuck position. Rewrite the comment above `ANCHOR_GAP` to match.

- [ ] **Step 5: The measuring helpers stop handling the class**

In `tests/utils/landing-measure.js`, remove the `.sticky` handling and its comments from `prepare()` and `measure()`.

- [ ] **Step 6: Run everything**

Run: `npm --prefix tests run test:quick`, then `npm --prefix tests run test:layout`, then `npm --prefix tests run test:acceptance`
Expected: all pass, with the same skipped tests as before (the two record switches). The load-shift tests still report about 0.12 at load; Task 2 owns that.

- [ ] **Step 7: Docs**

Rewrite the second paragraph of "Booking Links and Where They Land" in `CLAUDE.md` for a bar that keeps its space. Search `CLAUDE.md`, `tests/README.md`, `docs/` and the comments in `index.html`, `css/` and `js/` for "leaves the page flow", "pins", "sticky" and "190px", and correct what is now untrue. In the photo design's "As built" section, add one line that points to the jumps design.

- [ ] **Step 8: Commit**

Site, tests and docs as separate commits, in the branch's style (`Site: ...`, `Tests: ...`, `Docs: ...`).

---

### Task 2: The hero keeps its size when the fonts arrive

**Files:**
- Modify: `index.html` (the head only: the font comment and one new `<link>`)
- Create: `css/fonts.css`, for the stand-in faces and the hero's and bar's font lists. Only `index.html` links it, after `css/animations.css`. `how-to-play.html` and `press.html` use some of the same class names (`.hero` among them), so these rules must live in a file those pages do not load.
- Modify: `CLAUDE.md` (the CSS file list, "Performance Architecture", and a short note where the CSS gotchas are)
- Test: `tests/layout/gates.spec.js`, and a quick spec for test 1

**Interfaces:**
- Consumes: from Task 1, `loadWithShiftLog(page)`, `shiftsSoFar(page)`, `total()`, `scrollToBottom(page)`, `shiftAddedWhileScrolling(page, beforeScroll)` in `gates.spec.js`. From `tests/utils/landing-measure.js`: `WIDTHS`, `PHONE_WIDTHS`, `WEB_FONTS`.
- Produces: four font families, named exactly `'Bebas Neue Stand-in Roboto'`, `'Bebas Neue Stand-in Arial'`, `'Barlow Stand-in Roboto'`, `'Barlow Stand-in Arial'`.

- [ ] **Step 1: Write the tests**

Test 1, quick, `the page head asks for the same fonts as css/base.css`: read `index.html` and `css/base.css` from disk. The `href` of the `<link rel="stylesheet">` to `fonts.googleapis.com` (with `&amp;` read as `&`) equals the address in base.css's `@import`. That link comes before the link to `css/base.css`.

Test 2, layout, `the hero and the booking bar take the same space before and after the fonts arrive`, at every size in `PHONE_WIDTHS` and `WIDTHS`:
  - Blocked state first: with `page.route`, abort every request to `fonts.gstatic.com`, load the page, wait for load and 500ms. Record top and height of `.hero-content`, of each child of `.hero-content`, and of `#booking-bar`.
  - Loaded state, in the same page: remove that route, load the page again, wait for `document.fonts.ready`, check both `WEB_FONTS` loaded. Record the same.
  - Every top and every height matches within 2.

Test 3, layout, replacing `every layout shift at load comes from the hero or the booking bar`, named `layout shift at load is 0.03 or less when the fonts arrive late`: hold every `fonts.gstatic.com` response 400ms, then `loadWithShiftLog(page)`. The total is 0.03 or less. Keep the existing check that every source is inside `LOAD_SHIFT_ALLOWED`, and the annotation.

Test 4, layout, replacing `whole scroll-through layout shift, with the bar pinning, is recorded`, named `a whole scroll to the bottom shifts 0.05 or less, with fonts and photos late`: fonts and `images/aln-*` both 400ms late, load, `scrollToBottom(page)`. The total is 0.05 or less. Keep the annotation and the console line.

- [ ] **Step 2: Run them**

Run: `npm --prefix tests run test:quick`, then `npm --prefix tests run test:layout -- gates`
Expected: test 1 fails (no link). Test 2 fails at the phone widths (the title is 173 tall blocked, 115 loaded, at 375). Tests 3 and 4 fail at about 0.12.

- [ ] **Step 3: Ask for the fonts in the head**

In `index.html`, add `<link rel="stylesheet" href="...">` with the `@import`'s address, after the two `preconnect` links and before `css/base.css`. Rewrite the comment above the `preconnect` links: the fonts are asked for here and by the `@import` in `css/base.css` (which the other pages rely on), and the two addresses must stay the same.

- [ ] **Step 4: Measure, then write the stand-in faces**

List every text element inside `.hero` and `#booking-bar` with its computed font family, weight and style. For each web font face in use, measure the width of those elements' own text in the web font and in local Arial, and set `size-adjust` to the ratio. Do the same against Roboto, loading Google's copy of Roboto in the measuring page only (never in the site).

Each face is `@font-face { font-family: <one of the four names>; src: local(...); size-adjust: N%; }`, with a `font-weight` range where Barlow's weights need different values (`local('Arial Bold')`, `local('Roboto Bold')` for the heavy ones). Each element's font list becomes: web font, Roboto stand-in, Arial stand-in, `sans-serif`.

Bebas Neue draws lower-case letters as capitals. `text-transform: uppercase` on the hero title makes the stand-in do the same. Use it only after measuring that the loaded title is the same width with and without it, and only if no test reads the title's `innerText` (the transform changes what `innerText` returns). Otherwise tune on the mixed-case text.

Measure with a throwaway spec inside `tests/` that imports the fixture, and delete it before committing.

- [ ] **Step 5: Tune until test 2 passes at every size**

If a size cannot be brought within 2px, stop and report the sizes and what is left. Do not widen the test.

- [ ] **Step 6: Run everything**

Run: `npm --prefix tests run test:quick`, then `npm --prefix tests run test:layout`, then `npm --prefix tests run test:acceptance`
Expected: all pass, same skips. Report the three numbers: shift at load, shift added while scrolling, whole scroll.

- [ ] **Step 7: Docs**

In `CLAUDE.md`: one bullet under "Performance Architecture" for the stand-in fonts and the head link, and a short gotcha: changing a font, a size or the words in the hero or the booking bar can bring the jump back, and test 2 by name is the check. In the photo design's "As built" section, correct the line that says the Lighthouse layout-shift check will not pass, and point to the jumps design. In the jumps design's "What is checked" section, record the measured values and the Roboto method.

- [ ] **Step 8: Commit**

Site, tests and docs as separate commits, in the branch's style.
