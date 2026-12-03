# tip32c — TIP32C PNP power transistor (TO-220) / TIP32C PNP-Leistungstransistor (TO-220)

Kind: authoritative maker document
Pins: 3; types: signal 3

## View
Shape `to`, package `to220`: label side towards the viewer, leads pointing down, pins left to right `1`, `2`, `3`. Basis: onsemi TIP32C/D PDF page 2, the TO-220 picture (isometric, marked face towards the viewer, leads down, 1 at the left), captioned `1.Base 2.Collector 3.Emitter`. Rendered and looked at.

## Sources
1. onsemi (Fairchild lineage), TIP32 / TIP32A / TIP32C PNP Epitaxial Silicon Transistor, Publication Order Number TIP32C/D, Rev. 2, November 2017. https://www.onsemi.com/pdf/datasheet/tip32c-d.pdf - PDF page 2 (pin legend, absolute maximum ratings), page 3 (thermal and electrical characteristics), accessed 2026-12.

## Cross-check
One maker document; same lead order as the NPN TIP31C sheet and the TIP120/D sheet.

## Choices
- PNP values are stored as magnitudes (the sheet prints them negative).
- Same spec set as TIP31C.

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | B | Base | Basis | signal |
| 2 | C | Collector | Kollektor | signal |
| 3 | E | Emitter | Emitter | signal |

## Specs
Values as written in the YAML (limits are maxima; PNP values are magnitudes). Dictionary: `specparams.yaml`.

| Param | Value | Condition | Page / table |
| --- | --- | --- | --- |
| Type | PNP transistor, medium power |  | onsemi TIP32C/D Rev. 2 (November 2017), PDF page 2, Absolute Maximum Ratings |
| Complementary type | TIP31C |  | onsemi TIP32C/D Rev. 2 (November 2017), PDF page 2, Absolute Maximum Ratings |
| V_CEO | max. 100 V |  | onsemi TIP32C/D Rev. 2 (November 2017), PDF page 2, Absolute Maximum Ratings |
| V_CBO | max. 100 V |  | onsemi TIP32C/D Rev. 2 (November 2017), PDF page 2, Absolute Maximum Ratings |
| V_EBO | max. 5 V |  | onsemi TIP32C/D Rev. 2 (November 2017), PDF page 2, Absolute Maximum Ratings |
| I_C | max. 3 A | DC | onsemi TIP32C/D Rev. 2 (November 2017), PDF page 2, Absolute Maximum Ratings |
| P_tot | max. 40 W | TC = 25 °C | onsemi TIP32C/D Rev. 2 (November 2017), PDF page 3, Thermal Characteristics (PC) |
| T_j | max. 150 °C |  | onsemi TIP32C/D Rev. 2 (November 2017), PDF page 2, Absolute Maximum Ratings |
| h_FE | min. 25 | IC = 1 A, VCE = 4 V | onsemi TIP32C/D Rev. 2 (November 2017), PDF page 3, Electrical Characteristics |
| h_FE | 10 ... 50 | IC = 3 A, VCE = 4 V | onsemi TIP32C/D Rev. 2 (November 2017), PDF page 3, Electrical Characteristics |
| V_CE(sat) | max. 1.2 V | IC = 3 A, IB = 375 mA | onsemi TIP32C/D Rev. 2 (November 2017), PDF page 3, Electrical Characteristics |
| f_T | min. 3 MHz | VCE = 10 V, IC = 500 mA, f = 1 MHz | onsemi TIP32C/D Rev. 2 (November 2017), PDF page 3, Electrical Characteristics |
