# irlml2502 — IRLML2502 (SOT-23) / IRLML2502 (SOT-23)

Kind: authoritative maker document (Infineon (International Rectifier))
Pins: 3; types: signal 3

## View
Shape `to`, package `sot23` (SOT-23), pins listed 1, 2, 3. Drawn from above with the marking side up: pin 1 lower left, pin 2 lower right, pin 3 alone at the top.
Basis for the pin order: IRLML2502PbF, PDF page 1: Micro3 symbol (pin 1 G, pin 2 S, pin 3 D).

## Sources
1. International Rectifier IRLML2502PbF HEXFET Power MOSFET, dated April 24, 2014, PDF pages 1, 2 and 7. https://www.infineon.com/assets/row/public/documents/24/49/infineon-irlml2502-datasheet-en.pdf. Accessed 2026-12.

## Pin table
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | G | Gate | Gate | signal |
| 2 | S | Source of the N-channel MOSFET | Source des N-Kanal-MOSFET | signal |
| 3 | D | Drain | Drain | signal |

## Cross-check
Maker sheet for the exact part; G, S, D agrees with the other SOT-23 MOSFETs of the catalog (rendered PDF page 1 and read it).

## Choices
Logic level: RDS(on) at 4.5 V and 2.5 V. ID 4.2 A is given at VGS = 4.5 V and TA = 25 °C. Qg conditions in the sheet: ID = 4.0 A, VDS = 10 V, VGS = 5.0 V.

## Specs
Values as in the YAML (limits without typ; P-channel values are magnitudes). Page numbers are PDF pages of the file downloaded 2026-12.

| param | value | condition | page/table |
| --- | --- | --- | --- |
| type | N-channel enhancement MOSFET, logic level |  | PDF p1 title, p2 RDS(on) at 2.5 V |
| vds | max 20 V |  | International Rectifier IRLML2502PbF (24 April 2014), PDF page 1, Absolute Maximum Ratings (VDS) |
| vgs | max 12 V | ± (either polarity) | International Rectifier IRLML2502PbF (24 April 2014), PDF page 1, Absolute Maximum Ratings (VGS) |
| id | max 4.2 A | TA = 25 °C, VGS = 4.5 V | International Rectifier IRLML2502PbF (24 April 2014), PDF page 1, Absolute Maximum Ratings (ID) |
| ptot | max 1.25 W | TA = 25 °C | International Rectifier IRLML2502PbF (24 April 2014), PDF page 1, Absolute Maximum Ratings (PD) |
| tj | max 150 °C |  | International Rectifier IRLML2502PbF (24 April 2014), PDF page 1, Absolute Maximum Ratings (TJ, TSTG -55 to +150 °C) |
| vgs_th | min 0.6 V, max 1.2 V | VDS = VGS, ID = 250 µA | International Rectifier IRLML2502PbF, PDF page 2, Electrical Characteristics (VGS(th)) |
| rds_on | typ 35 mΩ, max 45 mΩ | VGS = 4.5 V, ID = 4.2 A | International Rectifier IRLML2502PbF, PDF page 2, Electrical Characteristics (RDS(on)) |
| rds_on | typ 50 mΩ, max 80 mΩ | VGS = 2.5 V, ID = 3.6 A | International Rectifier IRLML2502PbF, PDF page 2, Electrical Characteristics (RDS(on)) |
| qg | typ 8 nC, max 12 nC | VGS = 5 V, VDS = 10 V, ID = 4 A | International Rectifier IRLML2502PbF, PDF page 2, Electrical Characteristics (Qg) |
