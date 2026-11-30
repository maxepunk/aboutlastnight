# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Landing page for "About Last Night" - a 90-120 minute immersive crime thriller experience combining escape room puzzles, roleplay, and social deduction.

**Live Site:** aboutlastnightgame.com (GitHub Pages)
**Run Dates:** Preview Performances November 9-23, Full Run December 4-28, 2025
**Location:** Off the Couch Games, Fremont, CA

## Technology Stack

**Zero Dependencies Architecture**
- HTML5, CSS3, Vanilla JavaScript (no frameworks, no libraries, no build tools)
- Google Apps Script for form backend
- GitHub Pages for hosting (auto-deploys from main branch)
- Google Sheets for data storage
- Only allowed external CDN: Google Fonts

**No Build Process**
- Direct HTML, CSS, JS in repository
- No package.json, node_modules, webpack, or transpilers
- Changes deploy automatically via git push

## Core Design Principles

### Content-First Architecture (CRITICAL)
The **primary use case is updating copy** (event details, pricing, dates). Everything is optimized for non-technical team members making text changes without understanding code.

**Key architectural decision:** Content stays in `index.html` with distinctive comment markers (not extracted to JSON/partials) to preserve Ctrl+F searchability and avoid requiring editors to understand templating or data binding.

**Comment Marker Pattern:**
```html
<!-- ═══════════════════════════════════════════════════════ -->
<!-- EDITABLE CONTENT: SECTION NAME                          -->
<!-- SAFE TO EDIT: What can be changed                       -->
<!-- FIND WITH: Search terms to locate this content          -->
<!-- ═══════════════════════════════════════════════════════ -->
```

Content editors search for ALL CAPS section names or specific text. Everything between markers is that section's content.

### File Organization Philosophy
```
HTML (index.html) = All content + structure (editable by non-technical users)
CSS (css/*.css)   = All visual styling (modular, maintainable by developers)
JS (js/*.js)      = All behavior (organized by concern)
```

**CSS Organization (css/ directory):**
- `base.css` - Reset, typography, CSS variables, global styling
- `layout.css` - Grid system, sections, responsive breakpoints
- `components.css` - FAQ items, buttons, cards, form styling
- `animations.css` - Keyframes, scroll effects, parallax backgrounds
- `fonts.css` - Stand-in fonts for the landing page's hero and booking bar. Only `index.html` links it

**JavaScript Organization (js/ directory):**
- `utils.js` - Device detection, UTM parameter tracking, hidden field population
- `forms.js` - Form submission, localStorage recovery, retry logic with exponential backoff
- `interactions.js` - Accordions, in-page link scrolling, scroll effects, analytics events (for index.html and how-to-play.html)
- `playtest-interactions.js` - Playtest-specific: spot counter, date selection, capacity fetching (for playtest.html)
- `feedback-interactions.js` - Feedback form: URL parameter parsing, form submission (for feedback.html)

### Progressive Enhancement
- Core content works without JavaScript
- Enhanced interactions layer on top (accordions, in-page link scrolling, parallax, form recovery)
- Accessibility preserved: WCAG AA compliance, keyboard navigation, screen reader support

## Common Development Tasks

### Deployment
```bash
git add .
git commit -m "description"
git push origin main
```
GitHub Pages auto-deploys from main branch. Changes live within 1-2 minutes.

**Pre-commit hook:** Validates staged HTML with `tidy`, blocks commits with validation errors and shows line numbers. It is opt-in per checkout (see "Installing Git Hooks") and does nothing until `tidy` is installed. Never use `git commit --no-verify` for deployment.

### Testing Locally
```bash
# Preview HTML directly (forms won't work)
start index.html    # Windows
open index.html     # macOS
xdg-open index.html # Linux

# Test forms (requires local server)
python3 -m http.server
# Then visit http://localhost:8000

# Automated tests (Playwright, in tests/; one-time: cd tests && npm run setup)
cd tests
npm run test:quick       # fast checks, form backends mocked
npm run test:layout      # landing page layout gates
npm run test:acceptance  # the 2026-11-29 photo upgrade as approved
```

**The three modes split by what they hold.** Quick and layout hold whatever the words and photos are, so a content editor's change (alt text, a quote, a step's line, an FAQ item) never fails them. There is one exception. The layout test "the hero and the booking bar take the same space before and after the fonts arrive" can fail after a change to the words, a font or a size in the hero or the booking bar. A failure means the page will jump on load again. The fix is to re-tune that face's `size-adjust` in `css/fonts.css` and recompute its two overrides, which are worked out from it. That is a developer's job (see "Stand-in Fonts" under the CSS gotchas). Acceptance pins the approved build: its words, file names, crops and page lengths. When the page's content changes on purpose, acceptance fails, and its values are updated or the test is retired. Layout and acceptance need the network, for Google Fonts.

**A plain local server sends analytics.** Opening `index.html` through `python -m http.server` loads the real `gtag` snippet and the booking widget, and each sends a page view to GA4. The Playwright suite does not: `tests/utils/fixtures.js` serves every page with the analytics tag and the widget stripped. Use the suite for measuring and checking the page. See `tests/README.md`.

**Full testing requires deployment** - Push to GitHub Pages to test live forms against Google Apps Script backend.

### Post-Deployment Validation
1. Wait 2-3 minutes for GitHub Pages deployment
2. Force refresh browser: **Ctrl+Shift+R** (Cmd+Shift+R on macOS)
3. Check form submission works (verify in Google Sheets)
4. Run Lighthouse audit: FCP < 1.5s, LCP < 2.5s, CLS < 0.1
5. Test keyboard navigation

### Rollback Procedures
```bash
# Option 1: Revert (recommended - preserves history)
git revert -m 1 HEAD
git push origin main

# Option 2: Hard reset (emergency only - rewrites history)
git reset --hard <commit-hash>
git push --force origin main

# Option 3: Restore from backup branch
git checkout pre-refactor-backup
```

### Updating Form Backends
1. Edit `FORM_HANDLER_GOOGLE_SCRIPT.js`, `PLAYTEST_GOOGLE_SCRIPT.js`, or `FEEDBACK_GOOGLE_SCRIPT.js` locally
2. Copy to Google Apps Script editor
3. Deploy new version: Deploy → Manage deployments → Edit → New version
4. **Critical:** Update endpoint URL in corresponding JS file if deployment creates new endpoint:
   - Main form: `js/forms.js`
   - Playtest: `js/playtest-interactions.js`
   - Feedback: `js/feedback-interactions.js`

### Installing Git Hooks
Pre-commit hook validates HTML before allowing commits. It is not installed by default; each checkout opts in:
```bash
# Copy hook from .githooks to .git/hooks
cp .githooks/pre-commit .git/hooks/pre-commit
chmod +x .git/hooks/pre-commit

# Or configure git to use .githooks directory
git config core.hooksPath .githooks
```

Requires `tidy` for HTML validation:
```bash
# Ubuntu/Debian/WSL
sudo apt-get install tidy

# macOS
brew install tidy-html5
```

What the hook does, from `.githooks/pre-commit`: it runs only when the commit stages an `.html` file. If `tidy` is missing it prints a warning and lets the commit through, without running anything else. With `tidy` present it validates each staged HTML file, then runs `npm run test:quick` if `tests/node_modules` exists.

## Architecture Patterns

### Form Resilience System
**FormRecovery API** (`js/forms.js`):
- Saves form data to localStorage with 7-day TTL
- Auto-recovers on network failure
- User-prompted restoration on page reload

**RetryManager** (`js/forms.js`):
- Exponential backoff for failed submissions
- User-friendly error messages
- Network failure handling

### Data Flow: Form Submission
1. User fills form in `index.html`
2. `forms.js` captures submission
3. Saves to localStorage (for recovery)
4. Submits to Google Apps Script endpoint
5. Script stores in Google Sheets + sends confirmation email
6. Success message displayed or error shown with retry option

### Performance Architecture
- **Passive scroll listeners:** every scroll, wheel and touch listener in `js/interactions.js` is passive. One scroll listener runs on the landing page: it pauses the scanlines while the page scrolls and restarts them 500ms after scrolling stops. `setupParallax()` would add one that updates once per animation frame, but only on a page with `.hero-bg-image` elements, and no page has them now
- **Fonts asked for early, with matched stand-ins:** `index.html` asks for the Google Fonts stylesheet with a `<link>` in its head, at the same address as the `@import` in `css/base.css` (which the other pages rely on), so the request starts one step sooner and the fonts download once. Until the fonts arrive, the hero and the booking bar draw in stand-in fonts from `css/fonts.css`, scaled so their lines break where the web fonts' do. Measured in the test browser (Chromium, with the Arial stand-ins and with Google's copy of Roboto), nothing in the hero or the bar moves when the fonts arrive at any size the stand-in test lists. What still moves: in Safari, about 2px per button line and the title's letters (Safari ignores the overrides); in browsers without `size-adjust` (Safari 16 and older), the hero as it did before this work; and at a few phone widths between the listed sizes, one line, by 13 to 15px (the bands are in `docs/superpowers/specs/2026-11-29-landing-page-jumps-design.md`)
- **GPU acceleration:** CSS transforms/opacity for parallax and animations
- **Minimal DOM manipulation:** Progressive enhancement approach
- **No render-blocking resources:** photos load lazily, and each one carries its real `width` and `height` or has its space reserved in CSS, so the page does not jump as they arrive. The landing page has no background photos; `how-to-play.html` and the playtest and feedback pages still sit on dimmed ones

### Scroll-Reveal Animations

`js/interactions.js` `initScrollReveal()` runs an `IntersectionObserver` (threshold 0.1, rootMargin -100px) that animates these element classes:

| Class | Animation | Used by |
|---|---|---|
| `.fade-in-section` | fade up from `translateY(30px)`, 1s ease-out | All major sections + image wrappers |
| `.memory-block` | slide from left (`translateX(-50px)`), 0.8s ease-out | FRAGMENTED MEMORIES blocks |
| `.testimonial` | slide from left, 0.8s ease-out | Player feedback + press quotes |
| `.personnel-file` | slide from left, 0.8s ease-out | Creator profile cards |

**Adding new animated elements:** if it should fade up like a section, just add the `fade-in-section` class to the wrapper element — the observer handles arbitrary elements with that class. For new element TYPES that need a different animation, add a new `forEach` block in `initScrollReveal()`.

**Nested `fade-in-section` is supported.** A child element with the class inside a parent with the same class gets its own discrete reveal moment when scrolled into view, independent of the parent's animation.

**Verifying scroll animations in playwright:** don't check initial computed styles at page load — for in-viewport elements the observer has already fired by the time you check. Instead: confirm the element is below the viewport (`getBoundingClientRect().top > innerHeight`), assert `opacity: 0`, call `scrollIntoView`, wait for the animation duration (1s or 0.8s), then assert `opacity: 1`.

### Analytics Events

`js/interactions.js` sends custom events to GA4 through the `gtag` snippet in the page head (`trackEvent()`):

| Event | Fires when | Params |
|---|---|---|
| `reach_NN_<name>` | A top-level `<section>`, the booking widget (`#otcContainer`) or the footer has stayed in view for 1 second. Landing page only, once per page load. | none |
| `cta_click` | A link to `#...`, a link with a `cta` class, or a link to `how-to-play.html` is tapped | `link_text`, `link_target`, `location` |
| `email_click` | A `mailto:` link is tapped | `location` |
| `faq_open` | An FAQ item opens (not when it closes) | `question` |

**Reach names come from the page.** `NN` is the section's position in page order and `<name>` is its `id` (or first class), so the GA4 Events report sorts as a drop-off curve: `reach_01_hero` … `reach_08_submit_evidence`, `reach_09_booking_widget`, `reach_10_footer`. Adding or reordering sections in `index.html` needs no JS change, but it renumbers the events, so compare counts only within one page layout.

**"In view"** means at least half of the section is on screen, or it fills at least half the screen. The 1-second dwell is there because the booking links (and the booking widget's own scroll-to-widget message) scroll past every section on the way down; a pass-through does not count.

**These events never reach GA from local testing.** On `localhost`, `127.0.0.1` and `file:` each event is written to the console with `console.debug` (`[analytics] name {params}`) and nothing is sent. In Chrome DevTools, turn on the Verbose level to see them. The page view is different: the `gtag` snippet sends it on every load, including a load from a local server (see "Testing Locally").

**Params need registering.** Event names show in GA4's standard reports with no setup. `location`, `link_text`, `link_target` and `question` appear only after each is registered as an event-scoped custom dimension in GA4 (Admin → Custom definitions).

### Booking Widget Scroll Guard

The Off the Couch embed script in `index.html` obeys a `scrollToTop` message from the widget by scrolling the page to `#otcContainer`. With the widget's default date set to "Earliest available date" (OTC → Booking site settings), the widget sends that message on every page load, which dragged visitors from the hero to the bottom of the page about two seconds after landing (found 2026-11-28).

A small inline script directly **above** the embed script stops this. It listens for the same message first. If the widget is off screen it drops the message. If the widget is on screen (a visitor changing date or moving to checkout) it calls `scrollToBookingWidget()` in `js/interactions.js`, which lands the widget's top just below the booking bar. The embed's own scroll would park the widget's top underneath the bar. The page's own booking links never touch this message; they scroll through `initSmoothScrolling()`.

**Keep the guard above the embed script.** It only works if its listener is registered first. When pasting a fresh embed snippet from OTC, replace the embed script only. After any change to the widget's default view in OTC, load the home page fresh and confirm it stays at the top.

### Booking Links and Where They Land

Every booking link ("Join the Party", "Let's Play!", the FAQ's "Scroll down") is `href="#book"`. `<div id="book">` sits directly above the widget in `index.html`, so the links land on the widget, not on the booking section's photo and intro text. `https://www.aboutlastnightgame.com/#book` works as a direct link, and the JSON-LD offer URL uses it. The section keeps `id="submit-evidence"` (CSS and old links depend on it).

In-page links scroll through `scrollToAnchor()` in `js/interactions.js`, which puts the target 16px below the booking bar. It has to account for the bar: `.booking-bar` is `position: sticky` (`css/layout.css`), so once the hero has scrolled away the bar stays at the top of the screen and covers what is under it. A target past the bar gets room for the bar's height as well as the 16px. The bar keeps its space in the page while it sticks, so nothing below it moves; no script pins it. `anchorScrollTop()` reads the hero's bottom from `.hero`, because a stuck bar reports its stuck position. `settleOnAnchor()` re-checks the landing once the page stops moving, and gives way if the visitor scrolls or taps first. A page opened on a link ending in `#book`, `#faq` or `#submit-evidence` gets the same correction after load.

### Image Treatment Patterns (`css/images.css`)

Seven CSS patterns for the landing page's photos. No section has a photo behind it any more (see "Background Images" below), so all of them are foreground photos on the plain page colour, `#0a0a0a`. The main breakpoint is 769px: phone up to 768px wide, wide from 769px. Two patterns have a second step: the six-step row becomes one row of six from 1200px, and the quote pairs widen their gap and padding from 1100px.

- **`.side-by-side`** — portrait image + paragraph cluster (260px wide image default; `.side-by-side--image-right` modifier flips to text-on-left). Mobile collapses to single column. Used in OUR PHILOSOPHY.
- **`.inline-banner`** — landscape strip inside the section's content column (max-width 900px).
- **`.section-closer-image` / `.section-prelude-image`** — cinematic 21:9 full-bleed strips that break out of section padding via negative margins. Closer hugs section bottom (OUR PHILOSOPHY), prelude hugs section top (the booking section). The body-level interlude strip, `.section-interlude-image`, is gone.
- **`.photo-head`**: photo header, the first child of four sections (What Happened, Fragmented Memories, What Exactly, FAQ). A full-width photo fades to the page colour at its bottom, and the next element is pulled up over the fade (58px on a phone, 84px wide) so the heading sits on it. The wrapper's inline `style` carries four values: `--h` and `--pos` (height and `object-position` on a phone), `--h-wide` and `--pos-wide` (the same from 769px). Heights are fixed pixels and do not grow with the screen. Modifiers: `.photo-head--dim` darkens a bright photo a little; `.photo-head--early` starts the fade lower, for a short header. **The readability rule:** the fade must be fully solid `#0a0a0a` behind the heading's letters, which means the last 62px of the header on a phone and the last 88px on wide screens. Nearly solid is not enough. A new photo or a new height needs the heading contrast checked again (`tests/layout/headers.spec.js`, 3.3:1 or better).
- **`.quote-pair`**: a photo with a quote. A top-level `<div>` (not a `<section>`) holding `.quote-photo` and the existing `.testimonial`. Phone: the photo is full width at 16:9 and fades out; the quote box tucks 1.2rem under it. Wide: side by side, photo at 16:10; `.quote-pair--left` or `--right` says which side the photo is on. Crop is `object-position` inline on the `<img>`.
- **`.object-row`**: three square close-ups in Fragmented Memories. The files are cropped square (600×600), so there is no crop value anywhere.
- **`.night`**: the six-step row, "How the night goes", in What Exactly. Phone: one row that scrolls sideways and snaps. 769 to 1199: two rows of three. 1200 and up: one row of six, wider than the text column. Steps 2 to 4 have the class `loop` and share one red rule. Each step's line is a `<figcaption>`; each photo's crop is `object-position` inline.

**Per-image crops live in the HTML**, NOT in the CSS class: inline `aspect-ratio` and `object-position` on the `<img>`, or the four custom properties on a `.photo-head`. They are tuned per source composition; the class handles layout/border/shadow. **Swapping an image requires re-tuning these values** to preserve the subjects in frame. Comment markers in the HTML flag this for content editors.

**`width` and `height` on photos.** The photos in the four newer patterns and the banner carry their file's real `width` and `height`, so the browser reserves their space before they load. An `<img>` with a `height` attribute keeps that many pixels of height unless CSS sets `height`. That is why `.inline-banner img` and `.quote-photo img` set `height: auto` (their ratio comes from `aspect-ratio`), `.photo-head img` and `.object-row img` set `height: 100%`, and `.night__row img` sets `212px` on a phone and `auto` from 769px. A new pattern whose photo carries `height` must set `height` in its CSS too. The side-by-side, closer and prelude photos carry no `width` or `height`.

See `docs/superpowers/specs/2026-11-29-landing-photo-upgrade-design.md` for the current layout, the per-photo values and the fade stops. `docs/superpowers/specs/2026-04-06-image-integration-design.md` is the earlier design that introduced the first three patterns.

## Form Integration Architecture

**Three separate forms with different backends:**

1. **Main Interest Form** (`index.html`)
   - Collects email for ticket launch notifications
   - Backend: `FORM_HANDLER_GOOGLE_SCRIPT.js`
   - Endpoint: Hardcoded in `js/forms.js`
   - Generates unique tracking ID (memory ID)

2. **Playtest Signup** (`playtest.html`)
   - Manages limited playtest spots with waitlist
   - Backend: `PLAYTEST_GOOGLE_SCRIPT.js`
   - Separate Google Apps Script deployment
   - Frontend: `js/playtest-interactions.js` (spot counter, date selection, capacity fetching)
   - **Date-agnostic architecture:** Backend dynamically discovers dates from database; content editors add/remove dates by editing HTML radio buttons only (no backend redeployment needed)

3. **Post-Show Feedback** (`feedback.html`)
   - Collects feedback after attendees experience the show
   - Backend: `FEEDBACK_GOOGLE_SCRIPT.js`
   - Frontend: `js/feedback-interactions.js` (URL param handling, form submission)
   - **URL parameter integration:** `?date=MMDD` pre-selects session date (e.g., `?date=1123`)
   - Links from post-show email with session-specific date parameter
   - Optional email capture for future updates mailing list

**Backend responsibilities** (Google Apps Script):
- Store submissions in Google Sheets
- Generate unique tracking IDs
- Send HTML-formatted confirmation emails (noir theme styling)
- Send alert emails to organizers

**Critical:** Form endpoint URLs are production. Breaking them breaks the live site.

### Playtest Multi-Date System Architecture

The playtest system supports multiple date options with independent capacity tracking:

**Frontend (playtest.html):**
- Radio buttons define available dates (format: `value="YYYY-MM-DD HH:MM"`)
- Spot counter displays capacity for currently selected date
- All date capacities loaded on page load (no fetch-on-select)
- Automatically disables past dates and auto-selects next available date
- User selection preserved across automatic 30-second capacity refreshes

**Backend (PLAYTEST_GOOGLE_SCRIPT.js):**
- **Date-agnostic design:** Accepts any date string from form submission
- Dynamically discovers dates from Google Sheets data (no hardcoded date list)
- GET request returns capacity data for all dates found in database
- Each date tracks capacity independently (20 spots, 5 minimum players)
- Waitlist positions assigned per-date when capacity reached

**Adding/Removing Playtest Dates:**
1. Edit radio buttons in `playtest.html` (search for "PLAYTEST DATES" marker)
2. Duplicate existing radio button block, update date/time/value
3. No backend redeployment required - backend discovers new dates automatically
4. Capacity system auto-initializes new dates (20 spots, 0 taken)

## Pre-Production Status

This project is in active development before launch:
- **Breaking changes are acceptable** - Refactor boldly when needed
- **Throw errors early** - Fail fast rather than silent fallbacks
- **No backwards compatibility required** - Optimize for best solution, not legacy support

## Important Files and Documentation

### Core Code Files
- `index.html` - Main landing page (all content)
- `playtest.html` - Playtest signup form
- `feedback.html` - Post-show feedback form
- `how-to-play.html` - Interactive game instructions page
- `press.html` - Press/media coverage and quotes
- `css/` - Modular stylesheets (base, layout, components, animations, playtest, feedback)
- `js/` - Modular JavaScript (utils, forms, interactions, playtest-interactions, feedback-interactions)
- `images/` - Hero images, media assets, MP4 video
- `downloads/` - Press kit
- `FORM_HANDLER_GOOGLE_SCRIPT.js` - Main form backend
- `PLAYTEST_GOOGLE_SCRIPT.js` - Playtest form backend
- `FEEDBACK_GOOGLE_SCRIPT.js` - Feedback form backend

### Documentation for Developers
- `docs/DEPLOYMENT.md` - Full deployment and rollback procedures
- `docs/MIGRATION_GUIDE.md` - Maps old→new file locations (post-refactor)
- `docs/COMMENT_MARKERS_TEST.md` - Test coverage for content markers
- `docs/superpowers/specs/2026-11-29-landing-photo-upgrade-design.md` - Current landing page photo layout: photo headers, photos with quotes, object close-ups, the six-step row, per-photo values
- `docs/superpowers/specs/2026-04-06-image-integration-design.md` - Earlier image design (side-by-side, banner, full-bleed strips); superseded in part by the 2026-11-29 design
- `tests/README.md` - Test suite modes, the stripped-pages fixture, layout baselines
- `FORM_IMPLEMENTATION.md` - Form integration architecture and alternatives
- `PLAYTEST_SETUP_GUIDE.md` - Playtest system setup instructions
- `FEEDBACK_SETUP_GUIDE.md` - Feedback form setup instructions

### Documentation for Content Editors
- `docs/QUICKSTART_CONTENT_EDITORS.md` - 5-minute onboarding for non-technical users
- `docs/CONTENT_GUIDE.md` - Detailed content location reference and troubleshooting
- `MarketingLanguagePressRelease.md` - Approved marketing copy and messaging

### Feature Development (SpecKit Workflow)
This project uses SpecKit for structured feature development:
- `.specify/` - SpecKit configuration and scripts
- `specs/<feature-number>-<name>/` - Feature specifications with spec.md, plan.md, tasks.md
- `.claude/commands/` - Slash commands for SpecKit workflow (`/speckit.specify`, `/speckit.plan`, `/speckit.tasks`, `/speckit.implement`)
- `.specify/memory/constitution.md` - Project principles enforced during planning

## What Developers Need to Know

**Working effectively on this project:**

1. **Content is sacred** - Never move or restructure content without updating docs
2. **Comment markers are navigation** - They tell content editors where to find things
3. **Zero-dependency principle** - No npm packages, no frameworks, no build tools
4. **Git hooks are protective** - HTML validation runs pre-commit once the hook is switched on and `tidy` is installed; never bypass
5. **Form endpoints are critical** - Test thoroughly, don't change URLs lightly
6. **Documentation is code** - Update guides when file structure changes
7. **Content editors are users** - Design for their experience, not developer convenience
8. **Time target:** < 2 minutes for content editor to update any piece of content
9. **Date management is content-first** - Playtest dates are added/removed in HTML only; backend discovers dates dynamically (no backend code changes needed)

## Critical Architectural Decisions

### Why Comment Markers Instead of Data Files?
Content editors use Ctrl+F to find text. Extracting content to JSON/data files would require:
- Understanding file relationships and data binding
- Running build processes to see changes
- Technical knowledge to map data → display location

Comment markers preserve "what you see is what you edit" while enabling direct file editing.

### Why Date-Agnostic Backend for Playtests?
Playtest dates change frequently during scheduling. Hardcoding dates in backend would require:
- Google Apps Script redeployment for every date change
- Developer involvement for content updates
- Potential for frontend/backend date mismatches

Date-agnostic design makes date management a pure content task (edit HTML radio buttons only).

## Google Apps Script Gotchas and Solutions

### POST Request Redirect Behavior
**Issue:** Google Apps Script Web Apps always return 302 redirects for POST requests. This is NORMAL behavior.
- Browsers automatically follow redirects → Forms work fine
- curl requires `-L` flag → Testing requires `curl -L`
- Content served from `script.googleusercontent.com`, not `script.google.com`

**Don't confuse curl failures with actual bugs** - If data appears in spreadsheet and emails send, the backend is working correctly.

### Google Sheets Auto-Converts Dates
**Critical Issue:** Google Sheets automatically converts text like "2025-10-26 15:00" to Date objects when stored in cells.

**Problem:**
- Frontend sends: `"2025-10-26 15:00"` (string)
- Sheets stores as: `Sun Oct 26 2025 08:00:00 GMT...` (Date object)
- String comparisons fail when counting signups

**Solution (MUST USE):**
```javascript
// In PLAYTEST_GOOGLE_SCRIPT.js doPost()
const rowData = [[name, email, timestamp, spotNum, status, consent, timestamp, selectedDate]];
sheet.getRange(nextRow, 1, 1, 8).setValues(rowData);
sheet.getRange(nextRow, 8).setNumberFormat('@');  // Force column H to plain text
```

**Key Points:**
- Always use `setNumberFormat('@')` on date columns after writing
- Use `setValues()` instead of `appendRow()` to enable post-write formatting
- Column H (index 8) must store dates as plain text strings for comparison logic

### Variable Scope in Google Apps Script
**Common Error:** `ReferenceError: [variable] is not defined`

**Cause:** JavaScript `const` and `let` are block-scoped. Variables declared inside `if` blocks are not accessible outside.

**Example of Bug:**
```javascript
if (formData.email) {
  const dateDisplay = formatDateForEmail(selectedDate);  // Scoped to if block
  // ... send user email
}
// dateDisplay NOT available here - organizer email will fail
```

**Solution:** Declare shared variables before conditional blocks.

### Testing Google Apps Script Locally
**You cannot test Google Apps Script locally.** The backend must be deployed to test:
1. Edit `.js` file locally
2. Copy entire file to Google Apps Script editor
3. Save in editor
4. Deploy → Manage deployments → Edit → New version
5. Test via GitHub Pages deployment (not localhost)

**Testing Checklist:**
- ✅ Data writes to Google Sheets
- ✅ User receives confirmation email
- ✅ Organizer receives notification email
- ✅ Frontend shows success message (not error)
- ✅ Spot counter updates immediately
- ✅ Capacity badges update correctly

## CSS Architecture Gotchas

### Background Images

No section of the landing page below the hero has a background photo. They all sit on the plain page colour, `#0a0a0a`, and every photo there is an `<img>` in `index.html`. The only background photo left on the landing page is the hero's still, `ALN-marcusisdead.jpg`, which `css/layout.css` shows in place of the video when the visitor asks for reduced motion.

`css/layout.css` still gives the shared `.explanation-section` class a darkened `ALN-noirdrugwall.jpg` background. On the landing page the id rules `#what-exactly-is-about-last-night` and `#why-we-made-this` replace it with `#0a0a0a`. `how-to-play.html` sets its own section backgrounds in inline `style` attributes.

When checking what images a page actually renders, read its CSS as well as its HTML: `css/layout.css`, `css/playtest.css` and `css/feedback.css` set backgrounds for other pages.

### `.explanation-section p` Cascade Inheritance

`css/layout.css` applies styles to ALL `<p>` descendants of `.explanation-section` — including a `:first-of-type` callout treatment (red left border, red-tinted background, larger font) and `::before` chevron bullets. **Any new markup containing paragraphs inside an explanation-section will inherit these unless explicitly overridden at higher specificity.**

**Affected sections:** `#what-exactly-is-about-last-night`, `#why-we-made-this` (both use `.explanation-section`).

**Example:** the side-by-side image cluster in OUR PHILOSOPHY — the first cluster paragraph got the unwanted red-bordered lead callout because it was `<p>:first-of-type` inside `.side-by-side__text`, and the existing `.explanation-section p:first-of-type` rule outranked the simpler `.side-by-side__text p` override. Fix: a more-specific selector (`.explanation-section .side-by-side__text p:first-of-type`) that resets `border`, `background`, `padding`, `font-size`. See `css/images.css` for the existing override block as a template when adding new content inside explanation-sections.

**Second example:** the six-step row in WHAT EXACTLY. Its step lines are `<figcaption>`, not `<p>`, so the paragraph rules never reach them. The "Swipe →" hint under the row is a `<p class="night__hint">`, the first `<p>` in its parent, so it matches `.explanation-section p:first-of-type`. `css/images.css` resets it with `.explanation-section p.night__hint` (`font-size`, `color`, `margin`, `padding`, `border`, `background`) and `.explanation-section p.night__hint::before` (no chevron). Those selectors have the same specificity as the `:first-of-type` rules in `css/layout.css`, so they win only because `css/images.css` is linked after `css/layout.css` in `index.html`. Keep that order.

### Stand-in Fonts

`css/fonts.css` gives the hero and the booking bar stand-in fonts built on Roboto (Android) and Arial (iPhones, Macs, Windows), each scaled with `size-adjust` so its text takes the same width as Bebas Neue or Barlow. Each stand-in also carries `ascent-override` and `descent-override`, set to its web font's height above and below the baseline: the hero's buttons sit on a line whose height depends on those, and the title's letters sit in their line by them. Safari ignores the two overrides, so there the button lines and the title still move a little. The values are measured against the hero's and the bar's own words, the title as written (no capitals: a browser without `size-adjust` would draw capitals at full size, wider than before). On Android 12 and later the system Roboto is one variable file: `local('Roboto')` should resolve, but the weight-named faces (`Roboto Light`, `Roboto Light Italic`, `Roboto Bold`) may not, and then those lines draw in plain Roboto as they did before this work. Not checked on a phone.

**Changing a font, a size or the words in the hero or the booking bar can bring the jump back.** The check is the layout test "the hero and the booking bar take the same space before and after the fonts arrive" (`tests/layout/gates.spec.js`). If it fails, re-tune that face's `size-adjust` in `css/fonts.css` and recompute its two overrides, which are worked out from it; the method is in `docs/superpowers/specs/2026-11-29-landing-page-jumps-design.md`. The layout test "browsers that do not know size-adjust see the hero as they did before" checks that the stand-ins drawn at full size lay out as no stand-ins at all. Text below the first screen has no stand-ins and still re-wraps when the fonts arrive, out of sight.

## Common Debugging Patterns

### "Error on submit but data in spreadsheet"
**Diagnosis:** Backend succeeded but threw error after data write
**Check:**
1. Variable scope issues (using variables outside their scope)
2. Email sending failures (malformed addresses, quota exceeded)
3. Secondary operations failing after primary write

### "Spot counter shows wrong count"
**Diagnosis:** Date string comparison failing
**Check:**
1. Google Sheets column format (must be plain text, not date)
2. String normalization in comparison logic (`trim()` both sides)
3. Date format consistency (frontend and backend use same format)

### "Recovery prompt after successful submission"
**Diagnosis:** localStorage not cleared on success
**Check:**
1. `FormRecovery.clear()` called after confirmed success
2. Success detection happens before localStorage operations
3. No errors thrown between submission and clear

## Performance Standards

**Lighthouse Targets:**
- First Contentful Paint: < 1.5s
- Largest Contentful Paint: < 2.5s
- Cumulative Layout Shift: < 0.1
- Time to Interactive: < 3s

**Validation:**
Run after every significant change:
```bash
# In Chrome DevTools
Lighthouse → Performance audit → Generate report
```

**Common Performance Pitfalls:**
- Render-blocking CSS/JS (avoid inline styles for critical content)
- Layout-thrashing animations (use `transform`/`opacity` only)
- Non-passive scroll listeners (always use `{passive: true}`)
- Unoptimized images (use appropriate formats and sizes)
