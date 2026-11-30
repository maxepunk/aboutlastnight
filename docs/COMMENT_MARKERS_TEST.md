# Comment Marker Test

This file tests the box-drawing characters for comment markers to ensure they render correctly.

## Content Block Pattern

```html
<!-- ═══════════════════════════════════════════════════════ -->
<!-- EDITABLE CONTENT: [SECTION NAME]                        -->
<!-- SAFE TO EDIT: All text within this section              -->
<!-- FIND WITH: Search for "[SECTION NAME]"                  -->
<!-- ═══════════════════════════════════════════════════════ -->
```

## Image Block Pattern

```html
<!-- ═══════════════════════════════════════════════════════ -->
<!-- EDITABLE IMAGE: [IMAGE NAME]                            -->
<!-- SAFE TO EDIT: Replace src, update alt text              -->
<!-- DO NOT EDIT: class names, and the crop values tuned to  -->
<!--   this photo                                            -->
<!-- FIND WITH: Search for "[IMAGE NAME]" or the file name   -->
<!-- ═══════════════════════════════════════════════════════ -->
```

## Content and Image Markers in index.html

In page order. Search `index.html` for `EDITABLE CONTENT:` and `EDITABLE IMAGE:` to check this list against the file.

| Marker | Kind |
|--------|------|
| HERO SECTION | CONTENT |
| PRICING AND DATES | CONTENT |
| WHAT HAPPENED LAST NIGHT | CONTENT |
| WHAT HAPPENED HEADER | IMAGE |
| PHOTO WITH THE FIRST TRI-CITY QUOTE | IMAGE |
| FRAGMENTED MEMORIES | CONTENT |
| FRAGMENTED MEMORIES HEADER | IMAGE |
| THREE OBJECTS | IMAGE |
| PHOTO WITH THE SF CHRONICLE QUOTE | IMAGE |
| WHAT EXACTLY IS THIS | CONTENT |
| WHAT EXACTLY HEADER | IMAGE |
| HOW THE NIGHT GOES | CONTENT |
| WHAT EXACTLY CONTAINED BANNER | IMAGE |
| PHOTO WITH THE FIRST PLAYER QUOTE | IMAGE |
| WHY WE MADE THIS | CONTENT |
| PHILOSOPHY SIDE-BY-SIDE | IMAGE |
| PHILOSOPHY FULL-BLEED CLOSER | IMAGE |
| PHOTO WITH THE SECOND TRI-CITY QUOTE | IMAGE |
| FAQ HEADER | IMAGE |
| PHOTO WITH THE LAST PLAYER QUOTE | IMAGE |
| TICKETING WIDGET | CONTENT |
| BOOKING FULL-BLEED PRELUDE | IMAGE |
| FOOTER AND CONTACT INFO | CONTENT |

`tests/quick/landing-structure.spec.js` checks that every photo header, photo with a quote, object row and six-step row sits directly under an `EDITABLE IMAGE:` or `EDITABLE CONTENT:` marker. `tests/acceptance/landing-content.spec.js` checks those markers' names as approved on 2026-11-29.

## Structural Component Pattern

```html
<!-- ╔═══════════════════════════════════════════════════════╗ -->
<!-- ║ STRUCTURAL COMPONENT: [COMPONENT NAME]                 ║ -->
<!-- ║ SAFE TO EDIT: Text content only (not HTML structure)   ║ -->
<!-- ║ TO ADD NEW: Copy entire block between these markers    ║ -->
<!-- ║ DO NOT EDIT: IDs, classes, or HTML tags                ║ -->
<!-- ╚═══════════════════════════════════════════════════════╝ -->
```

## Interactive Behavior Marker

```html
<!-- ⚠ DO NOT EDIT BELOW: JavaScript dependencies (IDs, classes, data attributes) ⚠ -->
```

## UTF-8 Encoding

These characters require UTF-8 encoding (which is the default for HTML5):
- ═ (U+2550) - Box Drawings Double Horizontal
- ║ (U+2551) - Box Drawings Double Vertical
- ╔ (U+2554) - Box Drawings Double Down and Right
- ╗ (U+2557) - Box Drawings Double Down and Left
- ╚ (U+255A) - Box Drawings Double Up and Right
- ╝ (U+255D) - Box Drawings Double Up and Left
- ⚠ (U+26A0) - Warning Sign

## VS Code Rendering Notes

- These characters render correctly in VS Code with any monospace font
- UTF-8 encoding is standard for `.html` files
- If characters appear as boxes, check file encoding (should be UTF-8)
- To verify encoding in VS Code: bottom-right corner should show "UTF-8"

**Verified**: ✅ These markers are ready for use in HTML files
