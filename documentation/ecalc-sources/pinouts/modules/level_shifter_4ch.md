# level_shifter_4ch — Logic level converter, 4-channel (BSS138) / Pegelwandler, 4 Kanäle (BSS138)

Kind: authoritative maker documents (SparkFun's schematic, board file and product page for its own board BOB-12009)
Pins: 12; types: power 2, ground 2, signal 8

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| JP2.1 | HV1 | Channel 1, high-voltage side (pairs with LV1) | Kanal 1, Seite der hohen Spannung (gehört zu LV1) | signal |
| JP2.2 | HV2 | Channel 2, high-voltage side (pairs with LV2) | Kanal 2, Seite der hohen Spannung (gehört zu LV2) | signal |
| JP2.3 | HV | High-side supply, for example 5 V; reference of the HV pull-ups | Versorgung der hohen Seite, zum Beispiel 5 V; Bezug der HV-Pull-ups | power |
| JP2.4 | GND | Ground, common to both sides | Masse, gemeinsam für beide Seiten | ground |
| JP2.5 | HV3 | Channel 3, high-voltage side (pairs with LV3) | Kanal 3, Seite der hohen Spannung (gehört zu LV3) | signal |
| JP2.6 | HV4 | Channel 4, high-voltage side (pairs with LV4) | Kanal 4, Seite der hohen Spannung (gehört zu LV4) | signal |
| JP1.6 | LV1 | Channel 1, low-voltage side (pairs with HV1) | Kanal 1, Seite der niedrigen Spannung (gehört zu HV1) | signal |
| JP1.5 | LV2 | Channel 2, low-voltage side (pairs with HV2) | Kanal 2, Seite der niedrigen Spannung (gehört zu HV2) | signal |
| JP1.4 | LV | Low-side supply, for example 3.3 V; drives the gates and the LV pull-ups | Versorgung der niedrigen Seite, zum Beispiel 3,3 V; speist die Gates und die LV-Pull-ups | power |
| JP1.3 | GND | Ground, common to both sides | Masse, gemeinsam für beide Seiten | ground |
| JP1.2 | LV3 | Channel 3, low-voltage side (pairs with HV3) | Kanal 3, Seite der niedrigen Spannung (gehört zu HV3) | signal |
| JP1.1 | LV4 | Channel 4, low-voltage side (pairs with HV4) | Kanal 4, Seite der niedrigen Spannung (gehört zu HV4) | signal |

The numbers are the header designators and pin numbers of SparkFun's schematic (JP1 "Low Voltage", JP2 "High Voltage"); the board itself prints only the names.

## View
Written for the board seen from the top side (the side of SparkFun's top silk screen and of the parts): `board` shape, `connector: none`, `top` HV1, HV2, HV, GND, HV3, HV4 from left to right, `bottom` LV1, LV2, LV, GND, LV3, LV4 from left to right.

Basis: SparkFun's Eagle board file. Outline 15.24 mm × 12.7 mm, origin at the lower left. Header JP2 lies at y = 11.43 mm (upper edge), pad 1 at x = 1.27 mm; header JP1 lies at y = 1.27 mm (lower edge), placed mirrored with pad 1 at x = 13.97 mm, so its pad 6 is at the left. The texts of the top silk layer (layer 21, not mirrored) read HV1, HV2, HV, GND, HV3, HV4 at x = 0.30, 2.97, 5.72, 7.92, 10.54 and 13.00 mm along the upper row and LV1, LV2, LV, GND, LV3, LV4 at x = 0.36, 2.84, 5.72, 7.92, 10.46 and 13.03 mm along the lower row. The signals put HV1 on JP2 pad 1 and LV1 on JP1 pad 6 and so on, so each HVn faces its LVn. The bottom silk layer repeats the names mirrored, at the same pads.

## Sources
1. SparkFun Electronics, schematic "Logic_Level_Bidirectional", REV V01, design by Patrick Alberts, 9/26/2013, https://cdn.sparkfun.com/datasheets/BreakoutBoards/Logic_Level_Bidirectional.pdf — one page, viewed: four identical channels, each a BSS138 (Q1 to Q4) with its gate on LV, a 10 kΩ pull-up from LVn to LV (R3, R2, R1, R6) and a 10 kΩ pull-up from HVn to HV (R4, R10, R5, R7); header JP1 "Low Voltage" 6 LV1, 5 LV2, 4 LV, 3 GND, 2 LV3, 1 LV4; header JP2 "High Voltage" 1 HV1, 2 HV2, 3 HV, 4 GND, 5 HV3, 6 HV4. Accessed 2026-11-29.
2. SparkFun Electronics, Eagle board file "Logic_Level_Bidirectional.brd", repository sparkfun/Logic_Level_Bidirectional, https://raw.githubusercontent.com/sparkfun/Logic_Level_Bidirectional/master/Hardware/Logic_Level_Bidirectional.brd — element positions and rotations, signal to pad assignments, silk-screen texts of layers 21 and 22 and the outline, as quoted under View. The XML was read through the fetch tool's extraction of the element, signal and text entries, not as a rendered drawing. Accessed 2026-11-29.
3. SparkFun Electronics, product page "SparkFun Logic Level Converter - Bi-Directional", BOB-12009, https://www.sparkfun.com/products/12009 — "High voltage (5V for example) to the 'HV' pin, low voltage (3.3V for example) to 'LV'", "also works with 2.8V and 1.8V devices", four pins per side, 0.63 x 0.52 inch. Read. Accessed 2026-11-29.

Could not be opened: SparkFun's hookup guide for the board (HTTP 403).

## Cross-check
Schematic and board file agree on every header pin. The product page agrees on the meaning of HV, LV and GND. The board file gives 15.24 × 12.7 mm, the product page 16.05 × 13.33 mm; the difference does not affect the pins.

## Choices
- `board` shape with `top` and `bottom`, because the two headers lie on opposite edges and the pairs face each other.
- The eight channel pins are `signal`: the board does not fix what they carry.
- "An idle line is high on both sides" and "no regulator" are read from the schematic. No statement about speed, bus types or the lowest usable LV beyond SparkFun's "2.8V and 1.8V devices" is made; the BSS138 datasheet was not read.
- Clones: Joy-IT's KY-051 page was opened as a possible second board; it describes a different design (VCCa, VCCb, OE, A1 to A4, B1 to B4), so it says nothing about copies of this board. No copy was verified, and the notes say so.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| JP2.1 | HV1 | signal | schematic JP2 pin 1; board file signal HV1 on JP2 pad 1, top silk HV1 leftmost in the upper row |
| JP2.3 | HV | power | schematic JP2 pin 3 and the four HV pull-ups; board file signal HV on JP2 pad 3 |
| JP2.4 | GND | ground | schematic JP2 pin 4; board file signal GND on JP2 pad 4 and JP1 pad 3 |
| JP1.4 | LV | power | schematic JP1 pin 4, gates and LV pull-ups; board file signal LV on JP1 pad 4 |
| JP1.6 | LV1 | signal | schematic JP1 pin 6; board file signal LV1 on JP1 pad 6, top silk LV1 leftmost in the lower row |
| JP1.1 | LV4 | signal | schematic JP1 pin 1; board file signal LV4 on JP1 pad 1, top silk LV4 rightmost in the lower row |

UNVERIFIED: whether the many copies of this board keep its layout (none was read); electrical limits of the channels beyond what the product page says.
