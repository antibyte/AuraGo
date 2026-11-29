# keypad_4x4 — 4x4 matrix membrane keypad (8-pin ribbon connector) / Folientastatur 4x4 (Matrix), 8-poliger Flachbandanschluss

Kind: maker document for one product (Parallax 4x4 Matrix Membrane Keypad #27899) cross-checked with an independent figure (Last Minute Engineers)
Pins: 8; types: signal 8

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| R1 | R1 | Row 1: keys 1, 2, 3, A | Zeile 1: Tasten 1, 2, 3, A | signal |
| R2 | R2 | Row 2: keys 4, 5, 6, B | Zeile 2: Tasten 4, 5, 6, B | signal |
| R3 | R3 | Row 3: keys 7, 8, 9, C | Zeile 3: Tasten 7, 8, 9, C | signal |
| R4 | R4 | Row 4: keys *, 0, #, D | Zeile 4: Tasten *, 0, #, D | signal |
| C1 | C1 | Column 1: keys 1, 4, 7, * | Spalte 1: Tasten 1, 4, 7, * | signal |
| C2 | C2 | Column 2: keys 2, 5, 8, 0 | Spalte 2: Tasten 2, 5, 8, 0 | signal |
| C3 | C3 | Column 3: keys 3, 6, 9, # | Spalte 3: Tasten 3, 6, 9, # | signal |
| C4 | C4 | Column 4: keys A, B, C, D | Spalte 4: Tasten A, B, C, D | signal |

The connector prints nothing. R1 to R4 and C1 to C4 are the names of the figure of Last Minute Engineers; they stand in for pin numbers because the two sources number the eight positions in opposite directions.

## View
Written for the keypad seen from the front (keys facing you) with the ribbon and its 8-pin female connector pointing down: from left to right R1, R2, R3, R4, C1, C2, C3, C4. `drawn: socket` (the ribbon ends in a female connector); the other view is the mirror image, the keypad seen from its adhesive back.

Basis:
- Parallax documentation v1.2, page 2, "Figure 1: Matrix Keypad Connections": front view of the 16 keys with coloured traces to the cable, the cable positions numbered 8 7 6 5 4 3 2 1 from left to right; position 8 runs to the row 1-2-3-A, 7 to 4-5-6-B, 6 to 7-8-9-C, 5 to *-0-#-D, 4 to the column 1-4-7-*, 3 to 2-5-8-0, 2 to 3-6-9-#, 1 to A-B-C-D. The text agrees: columns are pins 1-4, rows are pins 5-8, and "pin 1" belongs to column 4.
- Last Minute Engineers, figure "4x4 Membrane Keypad Pinout": front view, connector positions 1 to 8 from left to right labelled R1, R2, R3, R4, C1, C2, C3, C4; text: "When you're looking at the front of the keypad, the row pins are on the left, and the column pins are on the right."

## Sources
1. Parallax Inc., "4x4 Matrix Membrane Keypad (#27899)", product documentation v1.2, 12/16/2011, 5 pages, copy at https://www.ece.nus.edu.sg/ee3032/html/Common/4x4MembraneKeypad.pdf (a 2-page extract with the same Figure 1 at https://cdn.shopify.com/s/files/1/0015/7571/4865/files/datasheet_keypad-4x4.pdf) — page 1 (maximum rating 24 VDC, 30 mA; bounce time 5 ms; "Interface: 8-pin access to 4x4 matrix"), page 2 (Figure 1 and the text on columns, pins 1-4, and rows, pins 5-8), revision history ("v1.1: Updated Figure 1 on page 2", "v1.2: Updated Figure 1 on page 2 (again)"). Figure rendered and read from the extract; text of both copies read. Accessed 2026-11-29.
2. Last Minute Engineers, "Interface 4×3 & 4×4 Membrane Keypad with Arduino": https://lastminuteengineers.com/arduino-keypad-tutorial/ — text on the row and column pins, wiring R1 to R4 and C1 to C4; figure https://lastminuteengineers.com/wp-content/uploads/arduino/4x4-Mambrane-Keypad-Pinout.png (image read). Accessed 2026-11-29.

## Cross-check
- Positions: both figures show, from left to right in the front view, the four row lines (row 1 first) and then the four column lines (column 1 first).
- Numbers: Parallax counts 8 to 1 from the left, Last Minute Engineers 1 to 8. The item uses names and the notes give both numberings.
- Parallax revised its Figure 1 twice (v1.1 and v1.2); only v1.2 was read. A search result mentions a Parallax forum post saying that an earlier figure was wrong when counted from the left; the post itself was not read, and the v1.2 figure agrees with the independent source.

## Choices
- `rows` with one row of eight, `outline: rect`, `contact: square`, `drawn: socket`, front view.
- Pin "numbers" are R1 to R4 and C1 to C4 instead of 1 to 8, because the sources' numbers run in opposite directions.
- All eight lines are `signal`: the keypad has no supply and no bus.
- No statement about ghosting or diodes: neither source covers it.
- Not covered: 3 × 4 and 1 × 4 membrane keypads, keypads with a common pin, capacitive (TTP229) keypads.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| R1 | R1 | signal | Parallax 27899 documentation v1.2 Figure 1, leftmost cable position (its number 8) to the row 1-2-3-A; Last Minute Engineers 4x4 pinout figure, position 1 = R1 |
| R4 | R4 | signal | Parallax Figure 1, fourth position from the left (its number 5) to the row *-0-#-D; Last Minute Engineers figure, position 4 = R4 |
| C1 | C1 | signal | Parallax Figure 1, fifth position from the left (its number 4) to the column 1-4-7-*; Last Minute Engineers figure, position 5 = C1 |
| C4 | C4 | signal | Parallax Figure 1, rightmost position (its number 1) to the column A-B-C-D, and text: pin 1 = column 4; Last Minute Engineers figure, position 8 = C4 |

UNVERIFIED: keypads of other makers that look the same (no maker is printed on most of them); the earlier Parallax figures (v1.0, v1.1) were not read.
