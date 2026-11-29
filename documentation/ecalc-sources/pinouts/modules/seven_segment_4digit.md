# seven_segment_4digit — 4-digit 0.56 inch 7-segment LED display, 12 pins (5641AS / 5641BS) / Vierstellige 7-Segment-LED-Anzeige 0,56 Zoll, 12 Pins (5641AS / 5641BS)

Kind: authoritative maker documents (XLITX datasheets of the 5641AS and 5641BS), cross-checked against another maker's pin-compatible part (Kingbright CC56-12EWA)
Pins: 12; types: signal 12 (first variant; every variant has the same pin numbers)

## Pins

Variant `cc_5641as` (5641AS (common cathode)):

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | E | Segment E (lower left) of all four digits, anodes | Segment E (unten links) aller vier Stellen, Anoden | signal |
| 2 | D | Segment D (bottom) of all four digits, anodes | Segment D (unten) aller vier Stellen, Anoden | signal |
| 3 | DP | Decimal points of all four digits, anodes | Dezimalpunkte aller vier Stellen, Anoden | signal |
| 4 | C | Segment C (lower right) of all four digits, anodes | Segment C (unten rechts) aller vier Stellen, Anoden | signal |
| 5 | G | Segment G (middle) of all four digits, anodes | Segment G (Mitte) aller vier Stellen, Anoden | signal |
| 6 | DIG4 | Digit 4 (rightmost): common cathode, low = digit on | Stelle 4 (ganz rechts): gemeinsame Kathode, low = Stelle an | signal |
| 7 | B | Segment B (upper right) of all four digits, anodes | Segment B (oben rechts) aller vier Stellen, Anoden | signal |
| 8 | DIG3 | Digit 3 (third from the left): common cathode, low = digit on | Stelle 3 (dritte von links): gemeinsame Kathode, low = Stelle an | signal |
| 9 | DIG2 | Digit 2 (second from the left): common cathode, low = digit on | Stelle 2 (zweite von links): gemeinsame Kathode, low = Stelle an | signal |
| 10 | F | Segment F (upper left) of all four digits, anodes | Segment F (oben links) aller vier Stellen, Anoden | signal |
| 11 | A | Segment A (top) of all four digits, anodes | Segment A (oben) aller vier Stellen, Anoden | signal |
| 12 | DIG1 | Digit 1 (leftmost): common cathode, low = digit on | Stelle 1 (ganz links): gemeinsame Kathode, low = Stelle an | signal |

Variant `ca_5641bs` (5641BS (common anode)):

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | E | Segment E (lower left) of all four digits, cathodes | Segment E (unten links) aller vier Stellen, Kathoden | signal |
| 2 | D | Segment D (bottom) of all four digits, cathodes | Segment D (unten) aller vier Stellen, Kathoden | signal |
| 3 | DP | Decimal points of all four digits, cathodes | Dezimalpunkte aller vier Stellen, Kathoden | signal |
| 4 | C | Segment C (lower right) of all four digits, cathodes | Segment C (unten rechts) aller vier Stellen, Kathoden | signal |
| 5 | G | Segment G (middle) of all four digits, cathodes | Segment G (Mitte) aller vier Stellen, Kathoden | signal |
| 6 | DIG4 | Digit 4 (rightmost): common anode, high = digit on | Stelle 4 (ganz rechts): gemeinsame Anode, high = Stelle an | signal |
| 7 | B | Segment B (upper right) of all four digits, cathodes | Segment B (oben rechts) aller vier Stellen, Kathoden | signal |
| 8 | DIG3 | Digit 3 (third from the left): common anode, high = digit on | Stelle 3 (dritte von links): gemeinsame Anode, high = Stelle an | signal |
| 9 | DIG2 | Digit 2 (second from the left): common anode, high = digit on | Stelle 2 (zweite von links): gemeinsame Anode, high = Stelle an | signal |
| 10 | F | Segment F (upper left) of all four digits, cathodes | Segment F (oben links) aller vier Stellen, Kathoden | signal |
| 11 | A | Segment A (top) of all four digits, cathodes | Segment A (oben) aller vier Stellen, Kathoden | signal |
| 12 | DIG1 | Digit 1 (leftmost): common anode, high = digit on | Stelle 1 (ganz links): gemeinsame Anode, high = Stelle an | signal |

## View
Written for the front view (digits upright and facing you, decimal points at the bottom, digit 1 at the left): the bottom row holds pins 1 to 6 from left to right, the top row pins 12 to 7 from left to right (so 7 is at the upper right). `rows` with two rows, `drawn: plug`; the mirror image is the pin side.

Basis:
- XLITX 5641AS and 5641BS datasheets, page 2 "Dimension & Diagram": front view with "PIN1" at the lower left of the pin field, six pins per row (2.54*5 = 12.7), the digits labelled DIG1 to DIG4 from left to right, and the internal diagram (DIG1 12, DIG2 9, DIG3 8, DIG4 6; A 11, B 7, C 4, D 2, E 1, F 10, G 5, DP 3).
- Kingbright CC56-12EWA, package dimensions: front view of the same 0.56 inch four-digit package with the numbers 1 (lower left), 6 (lower right), 7 (upper right) and 12 (upper left) at the corner pins, Dig1 to Dig4 from left to right, and the same internal circuit. XLITX marks only pin 1; the direction of the count comes from this drawing.

## Sources
1. XLITX Technology, "5641AS" datasheet, 4 pages, PDF created 2019-07-16: http://www.xlitx.com/datasheet/5641AS.pdf — page 1 (0.56-inch, red, Common-Cathode (CC), 4-digit, maker XLITX Technology), page 2 (drawing and internal diagram; rendered and read), page 3 (forward voltage 1.8 V typ. at IF = 10 mA; continuous forward current 30 mA; peak forward current 200 mA at duty cycle 1/10; text layer read). Accessed 2026-11-29.
2. XLITX Technology, "5641BS" datasheet, 4 pages, PDF created 2019-07-16: http://www.xlitx.com/datasheet/5641BS.pdf — page 1 (Common-Anode (CA)), page 2 (internal diagram with the same pin numbers and the diodes reversed; rendered and read). Accessed 2026-11-29.
3. Futurlec, product page 7FR5641AS with the images "NFD-5641 Series" (dimensions) and "NFD-5641Ax" (circuit): https://futurlec.com/LED/7FR5641AS.shtml, https://www.futurlec.com/Pictures/NFD-5641_Dimension.gif, https://www.futurlec.com/Pictures/NFD-5641AS_Circuit.gif — PIN 1 at the lower left of the front view, DIG.1 to DIG.4 from left to right, circuit DIG.1 12, DIG.2 9, DIG.3 8, DIG.4 6; A 11, B 7, C 4, D 2, E 1, F 10, G 5, DP 3. Images read. Accessed 2026-11-29.
4. Kingbright, "CC56-12EWA 14.22 mm (0.56 inch) Four Digit Numeric Display" datasheet, Ver. 1A (PDF of 2020-02-26): https://www.kingbrightusa.com/images/catalog/SPEC/CC56-12EWA.pdf — package dimensions with the corner pin numbers 1, 6, 7, 12 and the internal circuit (Dig1: 12, Dig2: 9, Dig3: 8, Dig4: 6; a 11, b 7, c 4, d 2, e 1, f 10, g 5, DP 3). Page 1 rendered and read. Used as an independent check. Accessed 2026-11-29.

## Cross-check
- XLITX's two datasheets agree on the pin numbers and differ only in the direction of the diodes.
- Kingbright's CC56-12 (another maker's common-cathode display in the same package) has the identical assignment and shows where pins 6, 7 and 12 are, which XLITX does not draw.
- Kingbright's part has additional points (DP5, DP6) in its drawing; the XLITX drawing shows four decimal points only. Only the XLITX parts are described.
- Futurlec's drawings for its NFD-5641 series (dimension and circuit images of the 7FR5641AS page) show the same PIN 1 position and the same circuit as XLITX, and likewise mark pin 1 only.
- What XLITX itself draws is the position of pin 1 and the function of every pin number. Where pins 2 to 12 sit (counter-clockwise, 7 at the upper right) follows from Kingbright's drawing of the pin-compatible package, not from XLITX's drawing.

## Choices
- `rows` with two rows instead of `dip`, for the same reason as in `seven_segment_1digit`: the digits stay upright.
- Two `variants` with the same pin numbers: `cc_5641as` and `ca_5641bs`.
- All pins are `signal`: the DIG pins are switched digit selects in a multiplexed display, not rails; the function text gives their polarity.
- The advice to switch the DIG pins with a transistor is general practice derived from the diagram (eight segments share one common pin), not a statement of the datasheets.
- Not covered: clock displays with a colon, displays of other sizes, four-digit displays with another pin count.

## Spot-check

Variant `cc_5641as`:

| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| 1 | E | signal | XLITX 5641AS datasheet page 2, internal diagram E = 1 and PIN1 at the lower left of the front view; Kingbright CC56-12EWA package drawing, pin 1 lower left, e = 1 |
| 3 | DP | signal | XLITX 5641AS page 2, DP = 3; Kingbright CC56-12EWA, DP = 3 |
| 6 | DIG4 | signal | XLITX 5641AS page 2, DIG4 = 6 (common cathode); Kingbright CC56-12EWA, Dig4: 6, pin 6 lower right |
| 8 | DIG3 | signal | XLITX 5641AS page 2, DIG3 = 8; Kingbright CC56-12EWA, Dig3: 8 |
| 9 | DIG2 | signal | XLITX 5641AS page 2, DIG2 = 9; Kingbright CC56-12EWA, Dig2: 9 |
| 11 | A | signal | XLITX 5641AS page 2, A = 11; Kingbright CC56-12EWA, a = 11 |
| 12 | DIG1 | signal | XLITX 5641AS page 2, DIG1 = 12 (common cathode); Kingbright CC56-12EWA, Dig1: 12, pin 12 upper left |

Variant `ca_5641bs`:

| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| 1 | E | signal | XLITX 5641BS datasheet page 2, internal diagram E = 1 and PIN1 at the lower left of the front view; Kingbright CC56-12EWA package drawing, pin 1 lower left, e = 1 |
| 3 | DP | signal | XLITX 5641BS page 2, DP = 3; Kingbright CC56-12EWA, DP = 3 |
| 6 | DIG4 | signal | XLITX 5641BS page 2, DIG4 = 6 (common anode); Kingbright CC56-12EWA, Dig4: 6, pin 6 lower right |
| 8 | DIG3 | signal | XLITX 5641BS page 2, DIG3 = 8; Kingbright CC56-12EWA, Dig3: 8 |
| 9 | DIG2 | signal | XLITX 5641BS page 2, DIG2 = 9; Kingbright CC56-12EWA, Dig2: 9 |
| 11 | A | signal | XLITX 5641BS page 2, A = 11; Kingbright CC56-12EWA, a = 11 |
| 12 | DIG1 | signal | XLITX 5641BS page 2, DIG1 = 12 (common anode); Kingbright CC56-12EWA, Dig1: 12, pin 12 upper left |

UNVERIFIED: displays of other makers sold under the same type number were not read; XLITX and Futurlec draw only pin 1, so the positions of pins 2 to 12 rest on Kingbright's drawing of the pin-compatible package (same pin functions, corner pins 1, 6, 7 and 12 marked).
