# Landing page jumps: design

**Status:** Approved by Max, 2026-11-29. He read the explanation of both jumps and their fixes and chose "Fix the jump first", so this is built on the photo-upgrade branch before that branch merges.

**Related:** `docs/superpowers/specs/2026-11-29-landing-photo-upgrade-design.md` (the photo layout this protects).

## Why

The landing page moves under the visitor twice. Both jumps were on the site before the photo upgrade. Measured 2026-11-29 in the test browser.

1. **The title, as the page loads, on phones.** The page draws its text in a stand-in font until the web fonts arrive. At 375 wide the stand-in is wider, so the title takes three lines (173px). When Bebas Neue arrives it takes two (115px). The title moves down 41px and "Join the Party" moves up 43px. Layout shift at load is about 0.12. Google calls 0.1 or less good. At 1440 wide nothing moves.
2. **The booking bar, as the hero scrolls away.** `js/interactions.js` pins the bar by making it `position: fixed`. A fixed element takes no room, so everything below jumps up by the bar's height: 194px at 375 wide, 100px at 1440. On the photo-upgrade page the first photo header (270px tall on a phone) loses its top 194px under the bar in one frame. A whole scroll-through scores 0.17 to 0.21.

## Goals

- Nothing below the booking bar moves when it pins or unpins, at any width.
- The hero and the booking bar take the same space, with the same line breaks, before and after the web fonts arrive, at every phone width the tests use.
- Booking links still land their target 16px below the bar.
- Layout shift at 375 by 812 with fonts and photos arriving late: 0.03 or less at load, 0.05 or less for a whole scroll to the bottom.

## Non-goals

- The bar's height on phones, its words, or how it looks.
- Where `#faq` lands. Today it lands about 4px under the bar, for a reason that is not the pin. It must be no worse.
- The other pages (`how-to-play.html`, `press.html`, `playtest.html`, `feedback.html`). They stay exactly as they are.
- Text below the first screen. It still re-wraps when the fonts arrive, out of sight.

## Anti-goals

- A visitor on a slow connection seeing the title in a stand-in font for the whole visit.
- Hard-coded addresses of Google's font files. Google changes them.
- Any change to how the page looks once it has loaded.

## Approaches

**The bar.**

1. **Let the browser stick it (picked).** `position: sticky` keeps the bar's space in the page, so nothing moves. No script is needed to pin it. The stylesheet already asks for this and cancels it eleven lines later.
2. Keep the script's pin and add a spacer as tall as the bar. The bar's height changes with the screen width and with the fonts, so the spacer would need re-measuring on every resize. More parts for the same result.

**The fonts.**

1. **Matched stand-in fonts, and an earlier request (picked).** Stand-in faces built on fonts the device already has, scaled so text takes the same width as in the web font. Lines break in the same places, so nothing moves when the web font arrives. The page head also asks for the fonts directly, which is one step sooner than today.
2. Preload the font files. That needs the hard-coded addresses the anti-goals rule out.
3. Let the browser skip the web font when it is slow (`font-display: optional`). The stand-in then stays for the whole visit.
4. Hide the hero's text until the fonts arrive. The first thing a visitor reads shows later, and not at all without JavaScript.

## The design

### Booking bar

- `.booking-bar` is `position: sticky; top: 0`, above everything it scrolls over. The `position: relative` that cancels it goes.
- The script no longer pins anything. `initStickyHeader()`, the `.sticky` class, the `.booking-bar.sticky` rule and its slide-down animation go. The bar is already at the top of the screen when it starts to stick, so there is nothing to slide.
- `anchorScrollTop()` in `js/interactions.js` keeps one job: when the landing spot is past the hero, leave room for the bar plus 16px. The two corrections for the bar leaving and rejoining the page flow go. `settleOnAnchor()` and `scrollToBookingWidget()` keep their behaviour.
- The print rule (`position: static`) stays.

### Fonts

- `index.html` asks for the fonts with a `<link rel="stylesheet">` in the head, before `css/base.css`, at the same address as the `@import` in `css/base.css`. The `@import` stays, because the other pages rely on it. The same address means one download.
- Stand-in faces (`@font-face` with `src: local(...)` and `size-adjust`) for Bebas Neue and for each Barlow weight the hero and the bar use. Each element's font list becomes web font, stand-in, `sans-serif`.
- Two stand-ins per web font. One is built on Roboto, which Android phones have. One is built on Arial, which iPhones, Macs and Windows have. Roboto comes first in the list, so a device that has it uses the stand-in tuned for it.
- Only the hero and the booking bar get the stand-ins. Their rules live in a new `css/fonts.css` that only `index.html` loads, because `how-to-play.html` and `press.html` share some class names with the landing page.
- Browsers that do not know `size-adjust` (Safari before 17) behave as today.

## What is checked, and what is not

- Checked in the test browser: no movement at the pin, link landings, the layout-shift scores, the other pages unchanged. The hero and the bar keep their size before and after the fonts at every size in the stand-in test's own list: the layout gates' sizes plus 393x852, 402x874, 412x915, 440x956, 744x1133, 768x1024, 810x1080, 820x1180, 1366x768 and 1536x864. Every size in that list is clean; none had to be left out. A second test checks that the stand-ins drawn at full size, as a browser without `size-adjust` draws them, lay the hero out as no `css/fonts.css` at all.
- Not checked: a real phone. The Arial stand-in is measured on this PC. The Roboto stand-in is tuned against Google's copy of Roboto and has not been seen on an Android phone. Since Android 12 the system Roboto is one variable file. `local('Roboto')` should resolve. The weight-named faces (`Roboto Light`, `Roboto Light Italic`, `Roboto Bold`) may not, and then the tagline, the awards line, the hook and the bold text draw in plain Roboto as they did before this work. After the site updates, a Lighthouse run on a phone profile is the outside check.
- Not clean: a few phone widths between the listed sizes, listed below.

### As measured, 2026-11-29

The test browser (Chromium on Windows) has no Roboto, so on this PC it draws the Arial stand-ins, from the system's own Arial files (Arial, Arial Bold, Arial Italic).

**The text.** The title is Bebas Neue 400, written "About Last", a hard break, "Night...". The tagline and the awards line are Barlow 300 in capitals. The hook is Barlow 300 italic (Barlow has no italic here, so the browser slants the upright). The press line and the bar's dividers are Barlow 400. The hero's buttons, the case number and everything else in the bar are Barlow 600 or 700, both drawn with Barlow's 700 face.

**The method.** Widths are measured with a canvas at 100px with no letter-spacing (`size-adjust` does not scale letter-spacing). For Roboto, Google's copy was loaded into the measuring page only.

- **A face that draws one phrase takes that phrase's measured ratio**: its width in the web font divided by its width in the local font. That is the hook: 96.66% against Arial Italic, 100.43% against Roboto Light Italic.
- **The title** is two lines with a hard break, and their ratios differ ("About Last" 75.57, "Night..." 72.13 against Arial; 74.70 and 71.70 against Roboto). The value sits between them, so each line is within about 2.3% of its width in Bebas Neue. At these sizes the title cannot reach the edge of its column with either value.
- **The other faces each draw several texts that want different values**, so they were chosen by a width scan. The hero and the bar were laid out with the fonts blocked and loaded at every width from 320 to 480 and at every size in the test's list, for each candidate value in steps of 0.1 (0.25 or 0.5 for Barlow 400). For the Roboto scan the stand-ins were drawn from Google's Roboto files. The value chosen is the one that is clean at every listed size and, among those, leaves the fewest widths from 320 to 480 with a different line break.

| Face | Arial | Chosen how | Roboto | Chosen how |
|---|---|---|---|---|
| Bebas Neue 400 | 73.8% | between the two lines | 73.2% | between the two lines |
| Barlow 300 | 87.9% | scan: list-clean from 87.5 to 88.0, fewest misses at 87.9 and 88.0 | 94.8% | scan: list-clean only at 94.7 and 94.8, fewest at 94.8 |
| Barlow 300 italic | 96.66% | measured ratio | 100.43% | measured ratio |
| Barlow 400 | 87.4% | measured ratio; the scan is the same from 85 to 89 | 95.2% | measured ratio; the scan is the same up to 95.5 |
| Barlow 600 and 700 | 87.9% | scan: list-clean from 87.9 to 90.9, fewest at 87.9 | 95.3% | scan: list-clean from 94.9 to 97.0, fewest at 95.3 |

Barlow 300 is held by the awards line from both sides: below the range it is too narrow at 810, above it too wide at 440. Barlow 700 is held between the bar's first line from 1280 up (too narrow below the range) and the second button at 360 (too wide above it). The Arial Barlow 700 value sits at the low end of its range: 87.8 breaks the bar's first line from 1280 up.

**Heights.** Widths alone left each hero button line 2px taller in the stand-in: the buttons are inline blocks with `overflow: hidden`, so the line they sit on takes its height from the font's height above and below the baseline, whatever the line-height. And the title's letters sat lower in their line. Each stand-in therefore also has `ascent-override` and `descent-override`, set to the web font's own values (Barlow 1.00 and 0.20, Bebas Neue 0.95 and 0.35) divided by its `size-adjust`, because the browser scales them by it. Safari does not support these two, so in Safari the button lines and the title still move a little.

**What is left between 320 and 480.** With the Arial stand-in, 14 of the 161 widths still break one line differently; with the Roboto stand-in, 11. At the reviewed build it was 37, and before this work 123.

| Widths | Arial stand-in | Roboto stand-in | How far the hero moves |
|---|---|---|---|
| 320 to 322 | the bar one line taller | the bar one line taller | the hero does not move; the bar is about 17px taller |
| 339 to 341 | the tagline one line shorter | the same | 15px |
| 344 to 346 | the first button one line shorter | clean | 14px |
| 351 | clean | the bar one line taller | the hero does not move |
| 352 to 355 | the second button one line taller | 352 and 353 the same, with the bar one line taller; 354 and 355 the bar only | 14px (the bar alone: the hero does not move) |
| 372 | the awards line one line shorter | clean | 13px |

From 805 to 811 (the 10.2-inch iPad on its end is 810 wide): clean with Arial; with Roboto, 811 alone has the awards line one line shorter (13px). 810 is clean with both.

**Results.** With either stand-in, every top and height in the hero and the bar matches the loaded page within 2px at every listed size. At 375 by 812 with the fonts 400ms late, layout shift at load is 0.0000 in every run, and so is a whole scroll to the bottom with fonts and photos late. Scrolling with the photos late adds 0.0016 to 0.0022 (that test does not hold the fonts). Before this work: 0.078 to 0.12 at load.

## Left to the builder

- The exact `size-adjust` values, found by measuring.
- Whether the bar needs any other style change to sit above the photo headers and scanlines.

## My calls, not Max's

Max approved fixing both jumps before the merge, with the fixes as explained: keep the bar's space, ask for the font earlier, give the stand-in the real font's proportions. Everything under "The design" beyond that is my choice of how: the browser's own sticking, dropping the slide-down animation, the Android stand-in, the scope (hero and bar only), and the score limits.
