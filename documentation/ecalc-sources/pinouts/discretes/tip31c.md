# tip31c — TIP31C NPN power transistor (TO-220) / TIP31C NPN-Leistungstransistor (TO-220)

Kind: authoritative maker document
Pins: 3; types: signal 3

## View
Shape `to`, package `to220`: label side towards the viewer, leads pointing down, pins left to right `1`, `2`, `3`. Basis: onsemi TIP31C/D PDF page 2, the TO-220 picture: an isometric view of the package with the marked face towards the viewer and the leads pointing down towards the viewer, numbered 1 at the left, captioned `1.Base 2.Collector 3.Emitter`. I rendered the page to an image and looked at it. This is the same view as the existing `tip120` item.

## Sources
1. onsemi (Fairchild lineage), TIP31A / TIP31C NPN Epitaxial Silicon Transistor, Publication Order Number TIP31C/D, Rev. 2, November 2017. https://www.onsemi.com/pdf/datasheet/tip31c-d.pdf - PDF page 2 (pin legend, absolute maximum ratings), page 3 (thermal and electrical characteristics), accessed 2026-12.

## Cross-check
One maker document. The same lead order (1 base, 2 collector, 3 emitter) appears in onsemi's TIP120/D and TIP3055/D (case 221A style 1), and the existing `tip120` item draws it the same way.

## Choices
- Names B, C, E; type `signal` for all three as for the other transistors of the catalog.
- The sheet's table lists the TIP31A and TIP31C only; the TIP31 and TIP31B are not in it, so the item names the TIP31C.
- ptot is the 40 W collector dissipation at TC = 25 °C from the thermal table; the TA = 25 °C value (2 W) is left out. hFE has two rows (1 A: min 25; 3 A: 10 to 50). No maker typical values exist in the sheet, so no typ.
- No `marking` spec (not an SMD part).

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
| Type | NPN transistor, medium power |  | onsemi TIP31C/D Rev. 2 (November 2017), PDF page 2, Absolute Maximum Ratings |
| Complementary type | TIP32C |  | onsemi TIP31C/D Rev. 2 (November 2017), PDF page 2, Absolute Maximum Ratings |
| V_CEO | max. 100 V |  | onsemi TIP31C/D Rev. 2 (November 2017), PDF page 2, Absolute Maximum Ratings |
| V_CBO | max. 100 V |  | onsemi TIP31C/D Rev. 2 (November 2017), PDF page 2, Absolute Maximum Ratings |
| V_EBO | max. 5 V |  | onsemi TIP31C/D Rev. 2 (November 2017), PDF page 2, Absolute Maximum Ratings |
| I_C | max. 3 A | DC | onsemi TIP31C/D Rev. 2 (November 2017), PDF page 2, Absolute Maximum Ratings |
| P_tot | max. 40 W | TC = 25 °C | onsemi TIP31C/D Rev. 2 (November 2017), PDF page 3, Thermal Characteristics (PC) |
| T_j | max. 150 °C |  | onsemi TIP31C/D Rev. 2 (November 2017), PDF page 2, Absolute Maximum Ratings |
| h_FE | min. 25 | IC = 1 A, VCE = 4 V | onsemi TIP31C/D Rev. 2 (November 2017), PDF page 3, Electrical Characteristics |
| h_FE | 10 ... 50 | IC = 3 A, VCE = 4 V | onsemi TIP31C/D Rev. 2 (November 2017), PDF page 3, Electrical Characteristics |
| V_CE(sat) | max. 1.2 V | IC = 3 A, IB = 375 mA | onsemi TIP31C/D Rev. 2 (November 2017), PDF page 3, Electrical Characteristics |
| f_T | min. 3 MHz | VCE = 10 V, IC = 500 mA, f = 1 MHz | onsemi TIP31C/D Rev. 2 (November 2017), PDF page 3, Electrical Characteristics |
