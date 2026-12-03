# irlz44n — IRLZ44N (TO-220) / IRLZ44N (TO-220)

Kind: authoritative maker document (Infineon (International Rectifier))
Pins: 3; types: signal 3

## View
Shape `to`, package `to220` (TO-220), pins listed 1, 2, 3. Drawn from the front: label side towards you, leads pointing down.
Basis for the pin order: Infineon IRLZ44NPbF Rev. 2.1 (12 August 2026), PDF page 1: TO-220 pin legend G, D, S (Gate, Drain, Source).

## Sources
1. Infineon / International Rectifier IRLZ44NPbF HEXFET Power MOSFET, Rev. 2.1 (12 August 2026), PDF pages 1 and 2. https://www.infineon.com/assets/row/public/documents/24/49/infineon-irlz44npbf-datasheet-en.pdf. Accessed 2026-12.

## Pin table
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | G | Gate | Gate | signal |
| 2 | D | Drain, also on the tab | Drain, auch an der Metallfahne | signal |
| 3 | S | Source of the N-channel MOSFET | Source des N-Kanal-MOSFET | signal |

## Cross-check
Maker sheet for the exact part. The G, D, S order matches the existing `irf540n` item (same Infineon family) and the TO-220 order of the other power MOSFETs in this batch.

## Choices
Logic level: the sheet lists Logic Level Gate Drive as a feature and gives RDS(on) at 5 V and 4 V. Qg is a maximum only (48 nC, VGS = 5 V). The gate threshold has min 1.0 V and max 2.0 V. The existing `irf540n` item also names IRLZ44N in its doc; this standalone page uses its own Infineon sheet.

## Specs
Values as in the YAML (limits without typ; P-channel values are magnitudes). Page numbers are PDF pages of the file downloaded 2026-12.

| param | value | condition | page/table |
| --- | --- | --- | --- |
| type | N-channel enhancement MOSFET, logic level |  | PDF p1 feature list (Logic Level Gate Drive) |
| vds | max 55 V |  | Infineon IRLZ44N Rev. 2.1 (12 August 2026), PDF page 1, Absolute Maximum Ratings / PDF p2 V(BR)DSS |
| vgs | max 16 V | ± (either polarity) | Infineon IRLZ44N Rev. 2.1 (12 August 2026), PDF page 1, Absolute Maximum Ratings (VGS) |
| id | max 47 A | TC = 25 °C, VGS = 10 V | Infineon IRLZ44N Rev. 2.1 (12 August 2026), PDF page 1, Absolute Maximum Ratings (ID @ TC = 25 °C) |
| ptot | max 110 W | TC = 25 °C | Infineon IRLZ44N Rev. 2.1 (12 August 2026), PDF page 1, Absolute Maximum Ratings (PD @ TC = 25 °C) |
| tj | max 175 °C |  | Infineon IRLZ44N Rev. 2.1 (12 August 2026), PDF page 1, Absolute Maximum Ratings (TJ, TSTG -55 to +175 °C) |
| vgs_th | min 1 V, max 2 V | VDS = VGS, ID = 250 µA | Infineon IRLZ44N Rev. 2.1 (12 August 2026), PDF page 2, Electrical Characteristics (VGS(th)) |
| rds_on | max 22 mΩ | VGS = 10 V, ID = 25 A | Infineon IRLZ44N Rev. 2.1 (12 August 2026), PDF page 2, Electrical Characteristics (RDS(on)) |
| rds_on | max 25 mΩ | VGS = 5 V, ID = 25 A | Infineon IRLZ44N Rev. 2.1 (12 August 2026), PDF page 2, Electrical Characteristics (RDS(on)) |
| rds_on | max 35 mΩ | VGS = 4 V, ID = 21 A | Infineon IRLZ44N Rev. 2.1 (12 August 2026), PDF page 2, Electrical Characteristics (RDS(on)) |
| qg | max 48 nC | ID = 25 A, VDS = 44 V, VGS = 5 V | Infineon IRLZ44N Rev. 2.1 (12 August 2026), PDF page 2, Electrical Characteristics (Qg) |
