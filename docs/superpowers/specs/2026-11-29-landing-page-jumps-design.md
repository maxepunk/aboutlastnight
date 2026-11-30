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

- Checked in the test browser: no movement at the pin, link landings, the hero's size before and after the fonts at every test width, the layout-shift scores, the other pages unchanged.
- Not checked: a real phone. The Arial stand-in is measured on this PC. The Roboto stand-in is tuned against Google's copy of Roboto and has not been seen on an Android phone. After the site updates, a Lighthouse run on a phone profile is the outside check.

## Left to the builder

- The exact `size-adjust` values, found by measuring.
- Whether the bar needs any other style change to sit above the photo headers and scanlines.

## My calls, not Max's

Max approved fixing both jumps before the merge, with the fixes as explained: keep the bar's space, ask for the font earlier, give the stand-in the real font's proportions. Everything under "The design" beyond that is my choice of how: the browser's own sticking, dropping the slide-down animation, the Android stand-in, the scope (hero and bar only), and the score limits.
