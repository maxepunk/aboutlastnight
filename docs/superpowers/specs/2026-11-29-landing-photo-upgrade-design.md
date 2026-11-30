# Landing page photo upgrade: design

**Date:** 2026-11-29
**Status:** Approved by Max, 2026-11-29
**Scope:** `index.html`, `css/layout.css`, `css/images.css`, `css/components.css`, `images/`, and the docs that describe them
**Replaces in part:** `2026-04-06-image-integration-design.md`. See "What this reverses" below.

## Why

The landing page should show more of the people who play, sooner, so that more visitors book. Today a phone visitor scrolls 2.1 screens before the first photo of players, and photos make up 11% of the page. Most section photos sit dimmed behind text, where they add mood and show nothing.

Max chose the photos from his Lightroom album of promotional photos. The layout was worked out in a mock-up that he reviewed on a phone and approved for wide screens on 2026-11-29.

## What a visitor gets

- A clear photo of players at the top of four sections, with the section heading sitting on a dark band at the bottom of the photo.
- A photo with five of the six quotes.
- A row of six photos, "How the night goes", that walks through the game in the order `how-to-play.html` gives it.
- Three close-ups of game objects in Fragmented Memories.
- On a phone, a page the same length as today's with twice the photo.

## Goals

1. First photo of players no more than 1.3 phone screens down. Today it is 2.1.
2. Photos are about 22% of the phone page. Today they are 11%.
3. The phone page gets no longer, and the booking widget starts no lower than it does today.
4. Every heading over a photo stays readable. Body text never sits on a photo.
5. The six-step row matches the game as `how-to-play.html` describes it.
6. A content editor can still find and swap any photo in under two minutes.

## Not part of this

- New photo shoots, maker headshots, or a photo of the entrance from outside. Max, 2026-11-29: "they might be nice, but just out of scope for what we want to do right now."
- The hero. The video stays as it is.
- Any other page. `how-to-play.html`, `press.html`, `playtest.html` and `feedback.html` must look the same after this as before.
- The booking widget, the forms, the analytics tag and events, the booking bar, and the JSON-LD block.
- New copy beyond the few words listed under "Copy".

## Must not happen

- The phone page gets longer, or the booking widget moves down it.
- Text becomes hard to read over a photo.
- A photo loads with no reserved space and pushes the page around as it arrives.
- The page downloads more photo data before the visitor scrolls than it does today. Today that is 1,277 KB of section backgrounds. After the change it is none.
- The `reach_NN_<name>` analytics events change their names. They are numbered by the order of top-level sections, so no top-level `<section>` may be added, removed or reordered.
- The `#book`, `#faq` and `#submit-evidence` links land in the wrong place.
- The site gains a dependency or a build step.
- Camera data ships in a photo. The repo and the site are public.

## What Max decided

All on 2026-11-29 unless noted.

- "Layout can change", not only the photos.
- Keep the current hero video.
- "Make sure you're considering readability for anything in the background."
- Photos come from his album. Unstarred ones may be used where they fill a need.
- The six-step row follows `how-to-play.html`. His correction to a first draft: the steps "don't quite align with how the game actually goes", and trading is "not a totally accurate reflection of how things work once you unlock information". So trade is one of three choices inside Decide.
- The row leads the "What exactly is" section. "Yes, much better, but we do need to address the overlap in the copy as well."
- The copy move described under "Copy". "Yes, this works."
- The Decide card keeps the whisper photo, and the terminal close-up is fine.
- Seven photo swaps toward his higher-rated photos. "Yes, all seven."
- The wide-screen layout is ready to write up.
- "We'll need to do well-considered visual testing of the desktop build before we confirm the real build finalized." This is the last gate under "Checks before it ships".

## What this reverses

The April 2026 design set two rules that this one drops. Max approved the mock-up with both dropped; they are named here so the change is deliberate.

- **"Preserve the noir-parallax system."** The dimmed photos behind six sections are removed. Those sections become the plain page colour, `#0a0a0a`.
- **"No player photo in the in-fiction sections."** What Happened Last Night and Fragmented Memories each get a photo of players as a header.

The April design's other rules still hold: crops are planned per photo, per-photo crop values live in the HTML next to the photo, and each photo has a comment marker.

## Constraints

- HTML, CSS and plain JavaScript only. No new JavaScript is needed; the fades are CSS.
- Content stays in `index.html` between comment markers.
- `css/layout.css` is shared with `how-to-play.html` and `press.html`. `css/components.css` is shared with every page, and `how-to-play.html` uses its `.faq-grid`, `.faq-item` and `.faq-question` for its own Trade, Expose and Bury cards. Every spacing change here must reach the landing page only.
- `.explanation-section p` styles every paragraph inside those sections, with a callout on the first one. New markup there must not pick that up by accident. See the note in `CLAUDE.md`.
- FAQ items and Who We Are cards carry a 24-pixel arrow at their right edge, drawn by `.accordion-trigger::after`. Their right padding is what keeps text clear of it.
- `CLAUDE.md` says a pre-commit hook runs `tidy` on the HTML. In this checkout the hook is not installed and `tidy` is not on the machine, and the hook as written lets a commit through when `tidy` is missing. So nothing checks the HTML today. Switching the hook on is Max's call and is not part of this build, because it would also run on every commit of a published report page. Installing `tidy` is a download and needs his go-ahead too. The build checks the page's structure another way (see "Checks before it ships") and runs the repo's own test suite by hand before each commit. The hook is never bypassed.
- A push to `main` publishes the site. Nothing is pushed without Max saying so. `main` is shared with other work, so check `origin/main..main` before any push.
- The analytics tag in the page head must stay byte for byte as it is. Search Console verifies through it.
- Opening the real `index.html` on `localhost` sends a page view to GA4, and the booking widget sends one too. Test through a local server that strips both from the page it serves. `common()` in the mock-up's `build.py` shows how.

## Approaches

Three ways to build it were considered.

1. **Into the site's stylesheets, one branch, one release.** New patterns go in `css/images.css`. Section backgrounds and spacing change in `css/layout.css`. Unused rules are deleted. Chosen.
2. **Three smaller releases.** Easier to check one at a time, but the in-between pages are longer than today's, because the tighter spacing and the removed strips are what pay for the photos. Traffic is too low for GA4 to tell the steps apart.
3. **An add-on stylesheet that overrides the current ones.** This is how the mock-up works. Fast, and easy to remove, but it leaves the old background and strip rules in place underneath, forced off by the new ones.

Max left the build method to Claude, who picked the first on 2026-11-29: it leaves one set of rules per section, and the length budget only balances when the whole change lands.

## The page, spot by spot

Spot numbers match the yellow markers in the mock-up. Numbers 10 and 15 were dropped with the photos the album does not have, so the list skips them.

| Spot | Where | What | Photo |
|---|---|---|---|
| 1 | What Happened Last Night | Photo header | `aln-10-marcus-wall.jpg`, new |
| 2 | Between What Happened and Fragmented Memories | Photo with the Tri-City quote "never this fun", photo on the left. Replaces the accusation strip. | `aln-11-laugh.jpg`, new |
| 3 | Fragmented Memories | Photo header | `aln-12-strangers.jpg`, new |
| 4 | Fragmented Memories, after the block ending "secure your alibi." | Three object close-ups | `aln-13-scanner.jpg`, `aln-14-tokens.jpg`, `aln-15-terminal.jpg`, new |
| 5 | After Fragmented Memories | Photo with the SF Chronicle quote, photo on the right | `aln-16-side-talk.jpg`, new |
| 6 | What exactly is 'About Last Night...'? | Photo header | `aln-17-evidence-wall.jpg`, new |
| 7 | Same section, straight after its first paragraph | Six-step row. Replaces the text-and-newspaper block. | see "The six-step row" |
| 8 | Same section, the banner under "You don't need to be an actor" | Photo swap in the existing banner | `aln-23-two-players.jpg`, new. Replaces the couch photo, which moves to step 1 of the row. |
| 9 | After that section | Photo with the player quote "The setup is unique", photo on the left | `aln-07-flashlights.jpg`, already on the site |
| 11 | Our Philosophy | Unchanged | `aln-05-intergenerational.jpg` |
| 12 | Our Philosophy, closing strip | Unchanged | `aln-06-joy-bar.jpg` |
| 13 | After Our Philosophy | Photo with the Tri-City quote "create some", photo on the right | `aln-24-document.jpg`, new |
| 14 | FAQ | Photo header | `aln-25-doorway.jpg`, new |
| 16 | After the FAQ | Photo with the player quote "amazed by the amount of work", photo on the left | `aln-26-the-room.jpg`, new |
| 17 | Booking section, opening strip | Unchanged | `aln-01-arrival.jpg` |

The player quote "Overall it was a lot of fun", after Who We Are, stays as words alone. Who We Are keeps its cards as they are.

## What comes off the page

- The accusation strip between What Happened and Fragmented Memories, and its photo `aln-09-accusation.jpg`.
- The closing strip in Fragmented Memories. Its photo, the flashlights, moves to spot 9.
- The newspaper photo `aln-02-newspaper.jpg` and the text-and-photo block it sat in.
- The dimmed photo behind each of six sections: `.party-scene`, `.narrative`, both `.explanation-section`s on this page, `.creators`, `.faq-section` and `.interest-form`. Each becomes plain `#0a0a0a`. The `.party-overlay` element goes with them. The scanline overlay on `.explanation-section` stays.
- The inline `style="background: ..."` on the two `.explanation-section` tags in `index.html`.

Delete `images/aln-02-newspaper.jpg` and `images/aln-09-accusation.jpg`. After the background rules go, `ALN-seatingarea.jpg` and `ALN-partyentry.jpg` in `images/` are used by nothing on the site (the press page has its own copies under `images/press/`); delete them too once a search of the whole repo confirms it. `ALN-noirdrugwall.jpg` and `ALN-puzzlingtogether.jpg` stay, because other pages use them.

## The four patterns

All four are new classes in `css/images.css`. Class names below are the mock-up's and may be kept.

There are two layouts: **phone**, up to 768 pixels wide, and **wide**, from 769 up. The six-step row has a third step at 1200.

### Photo header

A photo across the full width of the screen at the top of a section. It is clear at the top and fades to the page colour toward the bottom. The section's content is pulled up over the faded part, so the heading sits on the photo's dark lower band.

```html
<section id="narrative" class="narrative fade-in-section">
    <!-- comment marker: EDITABLE IMAGE: FRAGMENTED MEMORIES HEADER -->
    <div class="photo-head" style="--h: 280px; --pos: 50% 30%; --h-wide: 430px; --pos-wide: 50% 12%;">
        <img src="images/aln-12-strangers.jpg" alt="..." width="1600" height="901" loading="lazy">
        <div class="photo-head__fade"></div>
    </div>
    <div class="narrative-content"> ... </div>
</section>
```

- The header is the first child of its section. The section has no top padding. The header cancels the section's side padding so it reaches both screen edges.
- Height is fixed in pixels: `--h` on a phone, `--h-wide` on wide screens. It does not grow with the screen.
- The photo fills the header with `object-fit: cover`. Its crop is `--pos` on a phone and `--pos-wide` on wide screens. The two differ because a phone shows a tall slice of the photo and a wide screen shows a shallow band.
- The element after the header is pulled up by 58 pixels on a phone and 84 pixels on wide screens.
- **The rule that keeps headings readable:** the fade must be fully solid behind the heading's letters. On a phone the letters sit between 58 and 5 pixels above the header's bottom edge, so the last 62 pixels of the header are solid `#0a0a0a`. On wide screens they sit between 84 and 21 pixels above it, so the last 88 pixels are solid. Nearly solid is not enough: at 97%, a bright photo cut the heading's contrast from 3.36 to 1 down to 2.8 at some widths.

Heights, crops and fades for each header are in "Values for each photo".

### Photo with a quote

A wrapper around one photo and the existing quote block. The quote's own markup does not change.

```html
<!-- comment marker: EDITABLE IMAGE: PHOTO WITH THE SF CHRONICLE QUOTE -->
<div class="quote-pair quote-pair--right">
    <div class="quote-photo fade-in-section">
        <img src="images/aln-16-side-talk.jpg" alt="..." width="1200" height="857"
             style="object-position: 50% 20%;" loading="lazy">
    </div>
    <div class="testimonial testimonial--press"> ... unchanged ... </div>
</div>
```

- The wrapper is a `<div>` at the top level of the page, where the quote is today. It is not a `<section>`.
- **Phone:** the photo runs the full width of the screen at 16:9. Its bottom third fades to the page colour. The quote box follows and is pulled up 1.2rem so it tucks under the photo. The quote's words start below the photo.
- **Wide:** photo and quote sit side by side and are centred vertically against each other. The photo is 16:10 with the site's usual thin red border and shadow, and has no fade. `--left` puts the photo on the left, `--right` on the right. Sides alternate down the page: 2 left, 5 right, 9 left, 13 right, 16 left.
- Wide measurements: two columns of `1.05fr` and `1fr`; block no wider than 1080 pixels and centred; 3rem above and below. From 769 to 1099 wide: 1.5rem gap, 1.5rem side padding, quote padding `1.5rem 2rem`. From 1100: 2.5rem gap, 2rem side padding, quote padding `2rem 3rem`. Inside the pair the quote has no margin and no maximum width.

### Three object close-ups

```html
<!-- comment marker: EDITABLE IMAGE: THREE OBJECTS -->
<div class="object-row fade-in-section">
    <figure><img src="images/aln-13-scanner.jpg" alt="..." width="600" height="600" loading="lazy"></figure>
    <figure><img src="images/aln-14-tokens.jpg" alt="..." width="600" height="600" loading="lazy"></figure>
    <figure><img src="images/aln-15-terminal.jpg" alt="..." width="600" height="600" loading="lazy"></figure>
</div>
```

- Three equal squares in a row with 8 pixels between them, each with the thin red border. 2.4rem below the row.
- On wide screens the row is no wider than 720 pixels and is centred.
- The mock-up zooms into full photos with CSS. The build ships three files already cropped square to the same framing, so there is no zoom in the CSS and nothing for an editor to tune.

### The six-step row

```html
<!-- comment marker: EDITABLE CONTENT: HOW THE NIGHT GOES -->
<div class="night fade-in-section">
    <h3 class="night__title">How the night goes</h3>
    <div class="night__row">
        <figure class="wide"> ... step 1 ... </figure>
        <figure class="loop"> ... step 2, carries the words "Repeat until time runs out" ... </figure>
        <figure class="loop wide"> ... step 3 ... </figure>
        <figure class="loop loop--last"> ... step 4 ... </figure>
        <figure> ... step 5 ... </figure>
        <figure class="wide"> ... step 6 ... </figure>
    </div>
    <p class="night__hint">Swipe &rarr;</p>
</div>
```

Each step is a photo, then a numbered title, then one line. A thin red rule runs unbroken over steps 2, 3 and 4, with "Repeat until time runs out" at its start, to show that those three repeat.

| Step | Title | Line | Photo | Crop |
|---|---|---|---|---|
| 1 | Meet your character | Your identity, your relationships, your personal stakes. | `aln-08-couch-laughing.jpg`, already on the site | `62% 30%` |
| 2 | Unlock | Every puzzle unlocks a piece of the past. | `aln-18-lockbox.jpg` | `50% 32%` |
| 3 | Scan | Read what it holds. Backstory. Relationships. What actually happened at that party. | `aln-19-scan.jpg` | `85% 50%` |
| 4 | Decide | Bury a memory for profit. Expose it as evidence. Trade it for leverage. | `aln-20-whisper.jpg` | `56% 50%` |
| 5 | The group statement | One story the whole room agrees on, before the police arrive. | `aln-21-board.jpg` | `64% 50%` |
| 6 | The morning after | A report on your night arrives by email. | `aln-22-group.jpg` | `50% 40%` |

- **Phone:** one row that scrolls sideways and snaps card by card. Cards are 64% of the row's width; steps 1, 3 and 6 are 84%. Photos are 212 pixels tall. 10 pixels between cards. The row runs to both screen edges. "Swipe →" sits under it on the right.
- **769 to 1199 wide:** two rows of three, 14 pixels apart, photos at 4:3. Nothing scrolls sideways and the hint is hidden. The red rule runs over steps 2 and 3 on the first row and over step 4 on the second.
- **1200 and wider:** one row of six. The block is wider than the text column: `min(1400px, 100vw - 4rem)`, centred on the page. Titles drop from 1.4rem to 1.25rem.
- The block has 2.2rem above and 2.4rem below. The title is Bebas Neue, 1.7rem, red, centred.
- The row sits inside `.explanation-section`. Use `<figcaption>`, not `<p>`, for the lines, and give the hint the overrides it needs, so that neither picks up that section's paragraph styling.

## Values for each photo

Album numbers count from the top left of the Lightroom album as it opens. The Lightroom file name and asset id for each are in `album-picks.json` in the mock-up folder.

### Headers

| Spot | File | Album | Phone height | Phone crop | Wide height | Wide crop |
|---|---|---|---|---|---|---|
| 1 | `aln-10-marcus-wall.jpg` | 33 | 270 | `35% 50%` | 480 | `50% 7%` |
| 3 | `aln-12-strangers.jpg` | 27 | 280 | `50% 30%` | 430 | `50% 12%` |
| 6 | `aln-17-evidence-wall.jpg` | 241 | 260 | `40% 50%` | 410 | `50% 12%` |
| 14 | `aln-25-doorway.jpg` | 240 | 220 | `50% 45%` | 300 | `50% 45%` |

Both fade tables give how far the fade to `#0a0a0a` has gone, by pixels above the header's bottom edge. The fade runs in straight lines between the points.

**Phone fades.**

| Spot | Top of header | First point | Second point | Solid from |
|---|---|---|---|---|
| 1 and 3 | 0% | 10% done at 165 px | 68% done at 105 px | 62 px |
| 6 | 15% | 35% done at 156 px | 80% done at 100 px | 62 px |
| 14 | 0% | 10% done at 132 px | 72% done at 92 px | 62 px |

**Wide fades.**

| Spot | Top of header | 6% done at | 62% done at | 93% done at | Solid from |
|---|---|---|---|---|---|
| 1 and 3 | 0% | 250 px | 165 px | 120 px | 88 px |
| 6 | 10% | stays 10% down to 250 px | 165 px | 120 px | 88 px |
| 14 | 0% | 200 px | 145 px | 112 px | 88 px |

Spot 6 starts slightly dark at the top because its photo is bright all over. Spot 14 fades sooner because its photo's bright area sits low.

### Photos with quotes and the banner

| Spot | File | Album | Crop |
|---|---|---|---|
| 2 | `aln-11-laugh.jpg` | 25 | `60% 30%` |
| 5 | `aln-16-side-talk.jpg` | 28 | `50% 20%` |
| 8 | `aln-23-two-players.jpg` | 1 | banner at 2:1, `50% 22%` |
| 9 | `aln-07-flashlights.jpg` | on the site | `50% 10%` |
| 13 | `aln-24-document.jpg` | 23 | `50% 0%` |
| 16 | `aln-26-the-room.jpg` | 239 | `50% 45%` |

### Objects and step photos

| File | Album | Used in |
|---|---|---|
| `aln-13-scanner.jpg` | 208 | objects, left |
| `aln-14-tokens.jpg` | 48 | objects, middle |
| `aln-15-terminal.jpg` | 250 | objects, right |
| `aln-18-lockbox.jpg` | 56 | step 2 |
| `aln-19-scan.jpg` | 54 | step 3 |
| `aln-20-whisper.jpg` | 92 | step 4 |
| `aln-21-board.jpg` | 226 | step 5 |
| `aln-22-group.jpg` | 22 | step 6 |

Object framing in the mock-up, to reproduce when cropping the square files: each photo is first fitted to a square from its centre, then enlarged about a point. Scanner: 1.55 times about `56% 72%`. Tokens: 1.25 times about `50% 92%`. Terminal: 1.5 times about `88% 96%`.

## Copy

No sentence is deleted. Under "What exactly is 'About Last Night...'?", the four paragraphs that sat beside the newspaper photo become the six-step row plus three paragraphs.

**Moved into the row, word for word:**

- "Every puzzle unlocks a piece of the past." is the line on step 2.
- "Backstory. Relationships. What actually happened at that party." is on step 3.
- "Bury a memory for profit. Expose it as evidence. Trade it for leverage." is the line on step 4.

**The three paragraphs that follow the row:**

1. Call it narrative archeology. You're digging up secrets that belong to everyone in the room.
2. But here's the thing: you get to CHOOSE whether or not you share what you've found.
3. The "truth" that emerges isn't always the objective truth. Instead, as you discover more about yourself and others, you are piecing together a 'truth' convincing enough to the authorities to clear YOUR name.

CHOOSE and YOUR keep their `corrupt` styling. The section's first paragraph, the "You don't need to be an actor" paragraph, the banner, the closing question and the link to How to Play stay where they are.

**New words.** Max saw all of these in the mock-up.

- The row's title, "How the night goes", and "Repeat until time runs out". Claude's.
- The six step titles. They are the step names from `how-to-play.html`.
- Step 1's line. It is from `how-to-play.html`.
- "Read what it holds." at the start of step 3's line. Claude's.
- Step 5's line and step 6's line. Claude's.
- "Swipe →", phone only. Claude's.

Fragmented Memories is not touched. It says some of the same things in the story's voice.

## Spacing

The photos are paid for with tighter spacing. These values apply at every width unless marked.

| Where | Today, on wide screens | After |
|---|---|---|
| Side gutter of the sections below | 2rem | 1.25rem |
| `.party-scene` | at least 80% of the screen tall, content centred | as tall as its content |
| `.party-content` padding | 2rem all round | none above, 3.5rem below |
| `.narrative` padding | 8rem above and below | none above, 3.5rem below |
| `.explanation-section` padding, "What exactly is" | 6rem above and below | none above, 3.5rem below |
| `.explanation-section` padding, Our Philosophy | 5rem above and below | 3.5rem above, 5rem below |
| `.faq-section` padding | 6rem above and below | none above, 3.5rem below |
| `.creators` padding | 6rem above and below | 3.5rem above and below |
| `.interest-form` | 2rem side padding | 1.25rem side padding, the rest unchanged |
| The two remaining full-width strips | cancel a 2rem gutter | cancel the 1.25rem gutter |
| Phone only: FAQ grid | | 0.8rem between items, 1.5rem above the grid |
| Phone only: FAQ item padding | `1.25rem 2.5rem 1.25rem 1rem` | `1.1rem 2.5rem 1.1rem 1.2rem` |
| Phone only: FAQ question | 1.2rem, 0.75rem below | 1.35rem, nothing below |
| Phone only: Who We Are card | padding `1.5rem 2.5rem 1.5rem 1.25rem`, 2rem below | padding `1.6rem 2.5rem 1.6rem 1.4rem`, 1rem below |
| Phone only: quote blocks | 3rem above and below | 2.5rem above and below |

The phone rows' "today" values are today's phone values. The 2.5rem on the right of FAQ items and cards is the arrow's room and does not shrink.

These rules live in stylesheets other pages share. Whatever changes must leave `how-to-play.html` and `press.html` looking as they do now. How to scope the rules is the builder's choice.

## Photo files

The 17 exports are in `.superpowers/brainstorm/image-upgrade/exports/`, named `pN.jpg` where N is the album number plus one. That folder is not in git. `size_exports.py` beside it is a working example of the steps below.

- **Colour.** Lightroom exported in Display P3. Convert to sRGB. The site's photos are sRGB.
- **Camera data.** Strip it all.
- **Format.** JPEG, progressive, quality about 82.
- **Size by job.** Headers: 1600 pixels wide. Photos with quotes and the banner: 1200 wide. Step photos: 640 on the short side, because a phone shows them 212 pixels tall and the sharpest phones draw three pixels for each one. Objects: cropped square, 600 by 600. Never enlarge a photo past its export size.
- **Names.** As in the tables above, continuing the site's `aln-NN-name.jpg` series from 10 to 26.
- **Already on the site.** `aln-07-flashlights.jpg` is reused as it is, because the JSON-LD block also points at it. `aln-08-couch-laughing.jpg` is re-saved at 640 tall for its new, smaller job.
- **In the HTML.** Every `<img>` carries its real `width` and `height`, `loading="lazy"`, and alt text. The `width` and `height` in this document's examples are illustrations; use each file's own.

**Weight.** Today the landing page's photos, leaving out the hero, come to 2,428 KB: 1,151 KB of photos in the page and 1,277 KB of section backgrounds, which load at once because CSS backgrounds cannot wait. Measured at the sizes above, the 17 new files come to 1,818 KB and the whole set to 2,592 KB, 7% more than today. All of it loads only as the visitor scrolls near it. That trade is accepted: a little more in total, nothing up front.

## Alt text

Claude's wording, for Max to change freely.

| File | Alt text |
|---|---|
| `aln-10-marcus-wall.jpg` | Three players react in front of a graffiti wall that reads "Marcus always wins" |
| `aln-11-laugh.jpg` | Two players lean over a scanner and a clue sheet, one of them laughing |
| `aln-12-strangers.jpg` | A row of players sizing each other up under blue light |
| `aln-13-scanner.jpg` | A hand holding one of the memory scanners |
| `aln-14-tokens.jpg` | A player sorting memory tokens beside a scanner |
| `aln-15-terminal.jpg` | A terminal screen glowing in the dark |
| `aln-16-side-talk.jpg` | Two players talking quietly, face to face |
| `aln-17-evidence-wall.jpg` | Two players study a glowing wall of evidence bags |
| `aln-18-lockbox.jpg` | A player holding a padlocked wooden box |
| `aln-19-scan.jpg` | Three players lean in to read a scanner screen |
| `aln-20-whisper.jpg` | One player whispers to another over their character sheets |
| `aln-21-board.jpg` | A player points at the evidence board while others look on |
| `aln-22-group.jpg` | A whole group posing after the game in front of a graffiti wall |
| `aln-23-two-players.jpg` | Two players deep in conversation, one holding a document |
| `aln-24-document.jpg` | Two players showing off a document they found |
| `aln-25-doorway.jpg` | A dark doorway opening onto the neon-lit game room |
| `aln-26-the-room.jpg` | The empty game room, lit purple and green, graffiti across the walls |

Photos already on the site keep their alt text.

## For content editors

Each new block gets a comment marker in the page's existing style, with these points:

- **Photo headers.** The marker names the four values on the wrapper (`--h`, `--pos`, `--h-wide`, `--pos-wide`) and says they are tuned to this photo. A new photo needs new values, and the heading over it needs a readability check.
- **Photos with quotes.** The marker names the `object-position` crop.
- **Objects.** The marker says the files are square and need no crop value.
- **The six-step row.** The marker says the titles and lines are safe to edit, that the steps follow `how-to-play.html`, and that each photo has a crop value.

## Accessibility

- The six-step row scrolls sideways on a phone. Make the scrolling container reachable by keyboard and give it a label.
- The step numbers are visible text. If the row becomes a list, they must not be announced twice.
- "Repeat until time runs out" is attached to step 2 in the markup. Screen-reader users should be able to tell that it covers steps 2 to 4.
- Red headings on the page colour measure 3.36 to 1. That passes WCAG AA for large text, which needs 3 to 1, and is the most this red on this black can give. The headings over photos must match it at every width.

## Checks before it ships

Measured on the built page, served locally with the analytics tag and the booking widget stripped.

**Phone, 375 by 812.** The mock-up measures inside a 375-pixel frame with the booking bar unpinned; measure the build the same way.

| | Today | Target |
|---|---|---|
| Page length | 18.63 screens | no more than 18.63 |
| Booking widget starts | 16.97 screens down | no lower than 16.97 |
| First photo of players | 2.11 screens down | no more than 1.3 |
| Photo share of the page | 11% | 20% or more |
| Heading contrast over the four headers | | 3.3 to 1 or better at the brightest point behind the letters. The mock-up measures 3.36. |

**Wide.** Page length in pixels, with the booking bar unpinned:

| Width | Today | Mock-up | Target |
|---|---|---|---|
| 834 | 14,393 | 15,216 | within 1% of the mock-up |
| 1024 | 14,022 | 15,264 | within 1% |
| 1150 | 14,296 | 14,552 | within 1% |
| 1280 | 13,616 | 14,275 | within 1% |
| 1440 | 14,070 | 14,511 | within 1% |
| 1920 | 15,217 | 15,106 | within 1% |
| 2560 | 16,710 | 15,874 | within 1% |

- Heading contrast over the four headers: 3.3 to 1 or better at every width in the table. The mock-up measures 3.36.
- No sideways scroll of the page at 375 or at any width in the table.

The page is 3% to 5% longer than today on laptops and 6% to 9% longer on tablets. That is accepted. Today's page grows with the screen because its strips scale with it; the new headers do not.

**Everything else.**

- Lighthouse on a phone profile: first contentful paint under 1.5 seconds, largest contentful paint under 2.5 seconds, layout shift under 0.1.
- The landing page's photos, leaving out the hero, total no more than 2,700 KB, and none loads before the visitor scrolls near it. If the headers go to 2048 pixels after Max's review, that adds about 250 KB and the limit becomes 3,000 KB.
- On phones 360, 375, 390 and 414 pixels wide, FAQ questions and the names and subtitles on Who We Are cards stay at least 12 pixels clear of the arrow.
- `how-to-play.html` and `press.html` look the same before and after, compared at 375 and 1440 wide, by screenshot or by a record of every element's position and key styles.
- On `localhost` the console shows the same ten `reach_` event names as before the change, `reach_01_hero` to `reach_10_footer`.
- Links to `#book`, `#faq` and `#submit-evidence` land where they do today.
- New photos fade in on scroll like the page's other photos.
- The page can be used by keyboard, the row included.
- `tidy` reports no errors on `index.html`. If Max has not approved installing it, a structure check stands in: every tag closed and correctly nested, and no id used twice.

**Max's desktop review.** This is the last gate, and the build is not final until it passes. With the build on its branch and served locally, Max opens it full size in his own browser, on his own screens, and looks at:

- how sharp the four headers and the two remaining strips are,
- each header's crop at his screen widths, the "What exactly is" header most of all, where the back of a player's head sits mid-frame,
- the photos beside the quotes,
- the six-step row.

If the headers look soft, they ship at 2048 pixels wide. Three of the four exports are that wide and the doorway is 1,864. Other changes he asks for come back through this document.

Nothing is merged to `main` or pushed until Max says so.

## Docs to update in the same change

- `CLAUDE.md`: the image patterns section, and the section that says the backgrounds live in CSS, which will no longer be true of this page.
- `docs/CONTENT_GUIDE.md` and `docs/QUICKSTART_CONTENT_EDITORS.md`, wherever they describe photos or backgrounds on the landing page.
- `docs/COMMENT_MARKERS_TEST.md`, for the new markers.
- A line at the top of `2026-04-06-image-integration-design.md` pointing here.

## Calls Claude made, for Max to check

1. The build method: into the site's own stylesheets, on one branch, in one release.
2. File names `aln-10-…` to `aln-26-…`, and sizing each file for its job.
3. Total photo weight 7% above today's, in exchange for nothing loading before the visitor scrolls.
4. On a phone, the header fade is fully solid behind the heading. In the mock-up Max approved on a phone it was 96% solid there. The headers look the same and heading contrast rose from about 3.2 to 3.36.
5. On a phone, FAQ items and Who We Are cards keep today's 2.5rem on the right for the arrow. The mock-up had trimmed it to about 1.2rem, which left the arrow 2 pixels from the text on one question. Restoring it did not change the page's length.
6. The three object photos ship cropped square instead of being zoomed in CSS.
7. The alt text.
8. Deleting four image files the site will no longer use: the accusation and newspaper photos, and two section backgrounds.
9. Accepting a page 3% to 5% longer on laptops and 6% to 9% longer on tablets.

## Left to the builder

- How the CSS is arranged inside the three stylesheets, and how the shared rules are scoped so the other pages do not change.
- Class names, and whether the six-step row is a list.
- How each fade is written in CSS, as long as the tables' values and the contrast targets hold.
- The local test server.
- The wording of each comment marker, in the page's existing style.

## Reference

The mock-up is in `.superpowers/brainstorm/image-upgrade/`, which is not in git.

- `build.py` builds `now.html` (today) and `phone.html` (proposed, at every width) from the live `index.html`. Its CSS block and its `PICKS` table are the source of every value in this document.
- `mockup.html` shows both on a phone with notes for each spot.
- `serve.py` serves it on port 8010. The `mockup` entry in `.claude/launch.json` starts it.
- `album-picks.json` maps each photo to its Lightroom file.
- `window.__contrast()` in `phone.html` is the contrast measurement.

Where this document and the mock-up disagree, this document is right about intent and the mock-up is right about a number.

## As built

These notes were added by the build and are for Max's review. Nothing above this section was changed.

- **Phone FAQ spacing is tighter than the spacing table.** FAQ items have `1rem 2.5rem 1rem 1.2rem` padding and the FAQ grid a `0.75rem` gap, instead of the table's `1.1rem 2.5rem 1.1rem 1.2rem` and `0.8rem`, because on a true 375-pixel phone the mock-up was 25 pixels longer than today's page.
- **The phone "today" figures were taken in a frame with a scrollbar.** The figures in "Checks before it ships" came from a 375-pixel frame with a scrollbar. Measured on a true 375 by 812 phone, today's page is 15,008 pixels (18.48 screens) with the widget at 16.83 screens; the built page is 14,982 pixels, with the widget 26 pixels higher.
- **The two page jumps are fixed on this branch before it merges, by a later design,** `2026-11-29-landing-page-jumps-design.md`. This note used to say Lighthouse's layout-shift check would not pass, because the hero heading reflowed at load (about 0.12) and the booking bar left the page flow when it pinned. Both are now built: the bar sticks by CSS and keeps its space in the page, and the hero and the bar draw in matched stand-in fonts until the web fonts arrive. In the test browser at 375 by 812, with fonts and photos late, layout shift measures 0.0000 at load and for a whole scroll to the bottom. A Lighthouse run on a phone profile after the site updates is the outside check.
- **Not every `<img>` carries its real `width` and `height`.** That is true of the photos in the four new patterns. The three older photos (`aln-05`, `aln-06`, `aln-01`) carry none, and CSS reserves their space.
- **One string was added that "Copy" does not list:** the screen-reader sentence "Steps 2 to 4 repeat until time runs out."
- **On wide screens the red rule ends at step 4.** The mock-up ran it 14 pixels past step 4's right edge.
- **The pre-commit hook is not switched on by this work.**
- **The tests are split three ways.** Quick and layout hold whatever the words and photos are, so an editor's change to alt text, a quote, a step's line or the FAQ cannot fail them. Acceptance records this build as approved, its words, file names, crops and page lengths, and is updated or retired when the content changes on purpose. Before the split, the first legitimate copy change turned the pre-commit suite red, and the length gates could not pass or be re-baselined on any other checkout.
