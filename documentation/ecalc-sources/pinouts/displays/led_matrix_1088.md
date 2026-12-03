# led_matrix_1088 — 8x8 LED dot matrix 1088AS / 1088BS, 16 pins / LED-Punktmatrix 8x8 1088AS / 1088BS, 16 Pins

Kind: maker document for the 1088BS (TOPLITE A-1088BS datasheet) and cross-checked reproductions for the 1088AS (OASIS sheet, a vendor sheet covering both types, Handson Technology figure)
Pins: 16; types: signal 16 (first variant; every variant has the same pin numbers)

## Pins

Variant `as_row_cathode` (1088AS (rows cathodes, columns anodes)):

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | ROW5 | Row 5: cathodes of its eight LEDs | Zeile 5: Kathoden ihrer acht LEDs | signal |
| 2 | ROW7 | Row 7: cathodes of its eight LEDs | Zeile 7: Kathoden ihrer acht LEDs | signal |
| 3 | COL2 | Column 2: anodes of its eight LEDs | Spalte 2: Anoden ihrer acht LEDs | signal |
| 4 | COL3 | Column 3: anodes of its eight LEDs | Spalte 3: Anoden ihrer acht LEDs | signal |
| 5 | ROW8 | Row 8 (bottom row): cathodes of its eight LEDs | Zeile 8 (unterste Zeile): Kathoden ihrer acht LEDs | signal |
| 6 | COL5 | Column 5: anodes of its eight LEDs | Spalte 5: Anoden ihrer acht LEDs | signal |
| 7 | ROW6 | Row 6: cathodes of its eight LEDs | Zeile 6: Kathoden ihrer acht LEDs | signal |
| 8 | ROW3 | Row 3: cathodes of its eight LEDs | Zeile 3: Kathoden ihrer acht LEDs | signal |
| 9 | ROW1 | Row 1 (top row): cathodes of its eight LEDs | Zeile 1 (oberste Zeile): Kathoden ihrer acht LEDs | signal |
| 10 | COL4 | Column 4: anodes of its eight LEDs | Spalte 4: Anoden ihrer acht LEDs | signal |
| 11 | COL6 | Column 6: anodes of its eight LEDs | Spalte 6: Anoden ihrer acht LEDs | signal |
| 12 | ROW4 | Row 4: cathodes of its eight LEDs | Zeile 4: Kathoden ihrer acht LEDs | signal |
| 13 | COL1 | Column 1 (left column): anodes of its eight LEDs | Spalte 1 (linke Spalte): Anoden ihrer acht LEDs | signal |
| 14 | ROW2 | Row 2: cathodes of its eight LEDs | Zeile 2: Kathoden ihrer acht LEDs | signal |
| 15 | COL7 | Column 7: anodes of its eight LEDs | Spalte 7: Anoden ihrer acht LEDs | signal |
| 16 | COL8 | Column 8 (right column): anodes of its eight LEDs | Spalte 8 (rechte Spalte): Anoden ihrer acht LEDs | signal |

Variant `bs_row_anode` (1088BS (rows anodes, columns cathodes)):

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | ROW5 | Row 5: anodes of its eight LEDs | Zeile 5: Anoden ihrer acht LEDs | signal |
| 2 | ROW7 | Row 7: anodes of its eight LEDs | Zeile 7: Anoden ihrer acht LEDs | signal |
| 3 | COL2 | Column 2: cathodes of its eight LEDs | Spalte 2: Kathoden ihrer acht LEDs | signal |
| 4 | COL3 | Column 3: cathodes of its eight LEDs | Spalte 3: Kathoden ihrer acht LEDs | signal |
| 5 | ROW8 | Row 8 (bottom row): anodes of its eight LEDs | Zeile 8 (unterste Zeile): Anoden ihrer acht LEDs | signal |
| 6 | COL5 | Column 5: cathodes of its eight LEDs | Spalte 5: Kathoden ihrer acht LEDs | signal |
| 7 | ROW6 | Row 6: anodes of its eight LEDs | Zeile 6: Anoden ihrer acht LEDs | signal |
| 8 | ROW3 | Row 3: anodes of its eight LEDs | Zeile 3: Anoden ihrer acht LEDs | signal |
| 9 | ROW1 | Row 1 (top row): anodes of its eight LEDs | Zeile 1 (oberste Zeile): Anoden ihrer acht LEDs | signal |
| 10 | COL4 | Column 4: cathodes of its eight LEDs | Spalte 4: Kathoden ihrer acht LEDs | signal |
| 11 | COL6 | Column 6: cathodes of its eight LEDs | Spalte 6: Kathoden ihrer acht LEDs | signal |
| 12 | ROW4 | Row 4: anodes of its eight LEDs | Zeile 4: Anoden ihrer acht LEDs | signal |
| 13 | COL1 | Column 1 (left column): cathodes of its eight LEDs | Spalte 1 (linke Spalte): Kathoden ihrer acht LEDs | signal |
| 14 | ROW2 | Row 2: anodes of its eight LEDs | Zeile 2: Anoden ihrer acht LEDs | signal |
| 15 | COL7 | Column 7: cathodes of its eight LEDs | Spalte 7: Kathoden ihrer acht LEDs | signal |
| 16 | COL8 | Column 8 (right column): cathodes of its eight LEDs | Spalte 8 (rechte Spalte): Kathoden ihrer acht LEDs | signal |

## View
Written for the front view (LEDs facing you) with the pin row 1 to 8 at the bottom edge: pins 1 to 8 from left to right along the bottom, pins 16 to 9 from left to right along the top (so 9 is at the upper right). In this view column 1 is at the left and row 1 at the top. `rows` with two rows, `drawn: plug`; the mirror image is the pin side.

Basis:
- TOPLITE A-1088BS datasheet, "Package Outline Dimensions": front view with "PIN1" at the lower left; a second front view labels COL 1 to 8 from left to right and ROW 1 to 8 from top to bottom; the circuit gives the pin numbers of every row and column. An elevation drawn below the front view shows a row of eight pins and the print "TOP LIGHT A-1088BS" on a side face; the drawing does not state its projection method, so the record does not conclude which edge carries the print.
- Vendor sheet for the 1088BS and 1088AS, figure "Lattice size and pin ordering": front view with 1 at the lower left, 8 at the lower right, 9 at the upper right and 16 at the upper left, and the same column and row labels.

## Sources
1. TOPLITE (Top Light), "A-1088BS 3MM / 8×8 / 1.1 INCH (28MM) SUPER RED DOT MATRIX" datasheet, 6 PDF pages, copy distributed by the shop hestore.hu ("presented by the manufacturer"): https://hestore.eu/prod_getfile.php?id=11906 — maximum ratings (forward current 30 mA per segment, peak 120 mA at 1/10 duty, reverse voltage 5 V), characteristics (forward voltage 1.8 / 2.1 / 2.4 V at IF = 20 mA), package outline dimensions with PIN1, the COL and ROW labels and the circuit (COL 1 to 8: pins 13, 3, 4, 10, 6, 11, 15, 16; ROW 1 to 8: pins 9, 14, 8, 12, 1, 7, 2, 5; diodes with the anode at the row). Ratings page and outline page rendered and read. Accessed 2026-11-29.
2. OASIS (maker named on the sheet), "LED 8x8 matrix 3mm 1088AS", one-page sheet (PDF of 2014-05-02), copy in the repository d2r2/go-max7219: https://raw.githubusercontent.com/d2r2/go-max7219/master/docs/LED8x8_1088AS.pdf — circuit with COL 1 to 8 = pins 13, 3, 4, 10, 6, 11, 15, 16 and ROW 1 to 8 = pins 9, 14, 8, 12, 1, 7, 2, 5; "Type: Row Cathode Column Anode"; forward voltage 2.1V ~ 2.5V, forward current 20mA; 32mm x 32mm x 8.0mm. Rendered and read. Accessed 2026-11-29.
3. Unnamed vendor sheet "Dot-Matrix 8*8 LED Light Display 3mm Red", product model "total yang 1088BS, total yin 1088AS" (PDF of 2022-05-24), hosted by Electrónica Embajadores: https://www.electronicaembajadores.com/datos/pdf1/sm/smdl/smdl8x8m32.pdf — figure "Lattice size and pin ordering" (pins 1, 8, 9, 16 at the corners of the front view) and figure "Dot matrix pin definition" with one circuit for the 1088AS and one for the 1088BS (the same pin numbers, the diodes reversed). Both pages rendered and read. Accessed 2026-11-29.
4. Handson Technology, "User Guide: MAX7219 8x8 Dot Matrix Display Module", SKU DSP1172: http://www.handsontec.com/dataspecs/display/MAX7219-8x8.pdf — page 2, figure "Dot Matrix Display 1088AS": row 1 to 8 = pin no. 9, 14, 8, 12, 1, 7, 2, 5; column 1 to 8 = pin no. 13, 3, 4, 10, 6, 11, 15, 16. Rendered and read. Accessed 2026-11-29.

## Cross-check
- Row and column pin numbers: all four documents agree, for both types.
- Pin positions: TOPLITE (PIN1 at the lower left of the front view) and the vendor sheet (1, 8, 9, 16 at the corners) agree.
- Polarity of the 1088AS: OASIS ("Row Cathode Column Anode") and the vendor sheet's 1088AS circuit agree. Polarity of the 1088BS: TOPLITE's circuit and the vendor sheet's 1088BS circuit agree (anodes at the rows).
- Forward voltage: TOPLITE 1.8 to 2.4 V (2.1 V typical) at 20 mA for the BS, OASIS 2.1 to 2.5 V for the AS; the notes give TOPLITE's typical value.
- Shops and tutorials call the two types "common cathode" and "common anode" inconsistently; the item names the electrode at the rows and at the columns instead.

## Choices
- `rows` with two rows of eight, front view, instead of `dip`: the numbering is counter-clockwise like a DIP, but two rows keep the matrix in the orientation of the makers' drawings (row 1 at the top).
- Two `variants` with the same pin numbers: `as_row_cathode` and `bs_row_anode`.
- Pin names are ROW1 to ROW8 and COL1 to COL8; all pins are `signal` (no rail, the lines are multiplexed).
- The diode-tester hint is derived from the verified mapping (row 1 = pin 9, column 1 = pin 13) and the polarity of each type. It replaces a statement about the printed side face, which would have been an inference from the arrangement of TOPLITE's views.
- Not covered: matrices of other sizes, two-colour and RGB matrices, the MAX7219 module as a whole (item `max7219_matrix`).

## Spot-check

Variant `as_row_cathode`:

| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| 9 | ROW1 | signal | OASIS 1088AS sheet, circuit: ROW 1 = pin 9 (row cathode); vendor sheet 1088AS/1088BS, diagram 1088AS row 1 = 9 and pin 9 at the upper right; Handson Technology MAX7219 guide page 2, row 1 = 9 |
| 13 | COL1 | signal | OASIS 1088AS sheet: COL 1 = pin 13 (column anode); vendor sheet diagram 1088AS, column 1 = 13; Handson page 2, column 1 = 13 |
| 1 | ROW5 | signal | OASIS 1088AS sheet: ROW 5 = pin 1; vendor sheet: row 5 = 1 and pin 1 at the lower left; Handson page 2, row 5 = 1 |
| 5 | ROW8 | signal | OASIS 1088AS sheet: ROW 8 = pin 5; vendor sheet: row 8 = 5; Handson page 2, row 8 = 5 |
| 16 | COL8 | signal | OASIS 1088AS sheet: COL 8 = pin 16; vendor sheet: column 8 = 16 and pin 16 at the upper left; Handson page 2, column 8 = 16 |
| 3 | COL2 | signal | OASIS 1088AS sheet: COL 2 = pin 3; vendor sheet: column 2 = 3; Handson page 2, column 2 = 3 |

Variant `bs_row_anode`:

| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| 9 | ROW1 | signal | TOPLITE A-1088BS datasheet, package outline page: ROW 1 = pin 9 (row anode); vendor sheet 1088AS/1088BS, diagram 1088BS row 1 = 9 |
| 13 | COL1 | signal | TOPLITE A-1088BS: COL 1 = pin 13 (column cathode); vendor sheet diagram 1088BS, column 1 = 13 |
| 1 | ROW5 | signal | TOPLITE A-1088BS: ROW 5 = pin 1, PIN1 at the lower left of the front view; vendor sheet: row 5 = 1, pin 1 at the lower left |
| 5 | ROW8 | signal | TOPLITE A-1088BS: ROW 8 = pin 5; vendor sheet: row 8 = 5 |
| 16 | COL8 | signal | TOPLITE A-1088BS: COL 8 = pin 16; vendor sheet: column 8 = 16, pin 16 at the upper left |
| 3 | COL2 | signal | TOPLITE A-1088BS: COL 2 = pin 3; vendor sheet: column 2 = 3 |

## Specs
Values are quoted as in the cited source; temperatures in °C, the catalog stores kelvin.

| Param | Value | Condition | Source / page |
| --- | --- | --- | --- |
| resolution | 8 × 8 LEDs |  | TOPLITE A-1088BS datasheet title, 8×8 dot matrix |
| size | 1.1 inch (28 mm), 3 mm LEDs |  | TOPLITE A-1088BS datasheet title, 3MM / 8×8 / 1.1 INCH (28MM) |
| interface | None (bare LEDs, multiplexed) |  | TOPLITE A-1088BS datasheet, package outline with circuit |
| colour | Red (super red) |  | TOPLITE A-1088BS datasheet title, Super Red Dot Matrix |
| vf | min 1.8 V, typ 2.1 V, max 2.4 V | IF = 20 mA, per LED | TOPLITE A-1088BS datasheet, characteristics, forward voltage 1.8 / 2.1 / 2.4 V at IF = 20 mA |
| if_av | max 30 mA | continuous, per LED | TOPLITE A-1088BS datasheet, maximum ratings, forward current 30 mA per segment |

UNVERIFIED: which side face carries the printed type (TOPLITE draws a printed side face without stating the projection method; other makers were not read), so the pin 1 edge must be found by testing; no maker datasheet with a package drawing was read for the 1088AS itself (its pin positions follow the vendor sheet that covers both types and the TOPLITE drawing of the 1088BS).
