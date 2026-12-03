# seven_segment_1digit — Single-digit 0.56 inch 7-segment LED display, 10 pins (5161AS / 5161BS) / Einstellige 7-Segment-LED-Anzeige 0,56 Zoll, 10 Pins (5161AS / 5161BS)

Kind: authoritative maker documents (XLITX datasheets of the 5161AS and 5161BS), cross-checked against another maker's pin-compatible part (Kingbright SC56-11EWA)
Pins: 10; types: ground 2, signal 8 (first variant; every variant has the same pin numbers)

## Pins

Variant `cc_5161as` (5161AS (common cathode)):

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | E | Segment E (lower left), anode | Segment E (unten links), Anode | signal |
| 2 | D | Segment D (bottom), anode | Segment D (unten), Anode | signal |
| 3 | COM | Common cathode of all segments (pins 3 and 8 are connected); to ground | Gemeinsame Kathode aller Segmente (Pins 3 und 8 sind verbunden); an Masse | ground |
| 4 | C | Segment C (lower right), anode | Segment C (unten rechts), Anode | signal |
| 5 | DP | Decimal point, anode | Dezimalpunkt, Anode | signal |
| 6 | B | Segment B (upper right), anode | Segment B (oben rechts), Anode | signal |
| 7 | A | Segment A (top), anode | Segment A (oben), Anode | signal |
| 8 | COM | Common cathode of all segments (pins 3 and 8 are connected); to ground | Gemeinsame Kathode aller Segmente (Pins 3 und 8 sind verbunden); an Masse | ground |
| 9 | F | Segment F (upper left), anode | Segment F (oben links), Anode | signal |
| 10 | G | Segment G (middle), anode | Segment G (Mitte), Anode | signal |

Variant `ca_5161bs` (5161BS (common anode)):

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | E | Segment E (lower left), cathode | Segment E (unten links), Kathode | signal |
| 2 | D | Segment D (bottom), cathode | Segment D (unten), Kathode | signal |
| 3 | COM | Common anode of all segments (pins 3 and 8 are connected); to the positive supply | Gemeinsame Anode aller Segmente (Pins 3 und 8 sind verbunden); an die positive Versorgung | power |
| 4 | C | Segment C (lower right), cathode | Segment C (unten rechts), Kathode | signal |
| 5 | DP | Decimal point, cathode | Dezimalpunkt, Kathode | signal |
| 6 | B | Segment B (upper right), cathode | Segment B (oben rechts), Kathode | signal |
| 7 | A | Segment A (top), cathode | Segment A (oben), Kathode | signal |
| 8 | COM | Common anode of all segments (pins 3 and 8 are connected); to the positive supply | Gemeinsame Anode aller Segmente (Pins 3 und 8 sind verbunden); an die positive Versorgung | power |
| 9 | F | Segment F (upper left), cathode | Segment F (oben links), Kathode | signal |
| 10 | G | Segment G (middle), cathode | Segment G (Mitte), Kathode | signal |

## View
Written for the front view (digit upright and facing you, decimal point at the lower right): the bottom row holds pins 1 to 5 from left to right, the top row pins 10 to 6 from left to right (so 6 is at the upper right). `rows` with two rows, `drawn: plug`; the mirror image is the pin side.

Basis:
- XLITX 5161AS and 5161BS datasheets, page 2 "Dimension & Diagram": front view with "PIN1" at the lower left corner, five pins per row (2.54*4 = 10.16), and the internal diagram (A 7, B 6, C 4, D 2, E 1, F 9, G 10, DP 5, common 3 and 8).
- Kingbright SC56-11EWA, package dimensions: front view of the same 0.56 inch package with the numbers 1 (lower left), 5 (lower right), 6 (upper right) and 10 (upper left) at the corner pins and the same internal circuit. XLITX marks only pin 1; the direction of the count comes from this drawing, and it fits the XLITX diagram (E, D, common, C, DP along the bottom match the segment positions).

## Sources
1. XLITX Technology, "5161AS" datasheet, 4 pages, PDF created 2019-04-06: http://www.xlitx.com/datasheet/5161AS.pdf — page 1 (0.56-inch, red, Common-Cathode (CC), single digit, maker XLITX Technology), page 2 (drawing and internal diagram; rendered and read), page 3 (forward voltage 1.8 V typ. at IF = 10 mA; continuous forward current 30 mA; peak forward current 200 mA at duty cycle 1/10, 10 kHz; reverse voltage 5 V; rendered and read). Accessed 2026-11-29.
2. XLITX Technology, "5161BS" datasheet, 4 pages, PDF created 2019-04-06: http://www.xlitx.com/datasheet/5161BS.pdf — page 1 (Common-Anode (CA)), page 2 (internal diagram with the same pin numbers and the diodes reversed: common 3 and 8 at the anodes; rendered and read). Accessed 2026-11-29.
3. Last Minute Engineers, "How Seven Segment Display Works & Interface it with Arduino": https://lastminuteengineers.com/seven-segment-arduino-tutorial/ — for 10-pin single-digit displays in general, with the decimal point facing downward: "On the bottom row, you'll find pins 1 through 5 going from left to right." "On the top row, you'll find pins 10 through 6, also going from left to right."; "COM pins (usually pins 3 and 8) are connected together inside the display." Page text read. Accessed 2026-11-29.
4. Kingbright, "SC56-11EWA 14.22 mm (0.56 inch) Single Digit Numeric Display" datasheet: https://www.kingbrightusa.com/images/catalog/SPEC/SC56-11EWA.pdf — package dimensions with the corner pin numbers 1, 5, 6, 10 and the internal circuit (a 7, b 6, c 4, d 2, e 1, f 9, g 10, DP 5, common 3, 8). Page 1 rendered and read. Used as an independent check of the numbering direction. Accessed 2026-11-29.

## Cross-check
- XLITX's two datasheets agree on the pin numbers; they differ only in the direction of the diodes (common cathode against common anode).
- Kingbright's SC56-11 (another maker's common-cathode display in the same package) has the identical assignment and shows where pins 5, 6 and 10 are, which XLITX does not draw.
- The segment letters A to G and DP are at the same places in both makers' drawings.
- Last Minute Engineers describes the same count for 10-pin single-digit displays in words (bottom row 1 to 5 from the left, top row 10 to 6 from the left, decimal point down).
- What XLITX itself draws is the position of pin 1 and the function of every pin number. Where pins 2 to 10 sit follows from the two other sources, not from XLITX's drawing.

## Choices
- `rows` with two rows instead of `dip`: the numbering is counter-clockwise like a DIP, but a `dip` drawing would show the display turned by 90 degrees; two rows keep the digit upright (pins at the top and bottom edge).
- Two `variants` with the same pin numbers: `cc_5161as` and `ca_5161bs`.
- The common pins are `ground` in the common-cathode variant and `power` in the common-anode variant; segment pins are `signal`.
- The series-resistor advice follows from the bare diodes in the internal diagram.
- Not covered: other sizes, two-digit displays, displays with a different internal wiring.

## Spot-check

Variant `cc_5161as`:

| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| 1 | E | signal | XLITX 5161AS datasheet page 2, internal diagram E = 1 and PIN1 at the lower left of the front view; Kingbright SC56-11EWA package drawing, pin 1 lower left, e = 1 |
| 3 | COM | ground | XLITX 5161AS page 2, common pins 3, 8 (common cathode); Kingbright SC56-11EWA internal circuit, common 3, 8 |
| 5 | DP | signal | XLITX 5161AS page 2, DP = 5; Kingbright SC56-11EWA, DP = 5, pin 5 lower right |
| 7 | A | signal | XLITX 5161AS page 2, A = 7; Kingbright SC56-11EWA, a = 7 |
| 8 | COM | ground | XLITX 5161AS page 2, common pins 3, 8 (common cathode); Kingbright SC56-11EWA, common 3, 8 |
| 10 | G | signal | XLITX 5161AS page 2, G = 10; Kingbright SC56-11EWA, g = 10, pin 10 upper left |

Variant `ca_5161bs`:

| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| 1 | E | signal | XLITX 5161BS datasheet page 2, internal diagram E = 1 and PIN1 at the lower left of the front view; Kingbright SC56-11EWA package drawing, pin 1 lower left, e = 1 |
| 3 | COM | power | XLITX 5161BS page 2, common pins 3, 8 (common anode); Kingbright SC56-11EWA internal circuit, common 3, 8 |
| 5 | DP | signal | XLITX 5161BS page 2, DP = 5; Kingbright SC56-11EWA, DP = 5, pin 5 lower right |
| 7 | A | signal | XLITX 5161BS page 2, A = 7; Kingbright SC56-11EWA, a = 7 |
| 8 | COM | power | XLITX 5161BS page 2, common pins 3, 8 (common anode); Kingbright SC56-11EWA, common 3, 8 |
| 10 | G | signal | XLITX 5161BS page 2, G = 10; Kingbright SC56-11EWA, g = 10, pin 10 upper left |

UNVERIFIED: displays of other makers sold under the same type number were not read; XLITX draws only pin 1, so the positions of pins 2 to 10 on the XLITX part rest on Kingbright's drawing of the same package and on the description of Last Minute Engineers.
