# bss84 — BSS84 (SOT-23) / BSS84 (SOT-23)

Kind: authoritative maker document (onsemi)
Pins: 3; types: signal 3

## View
Shape `to`, package `sot23` (SOT-23), pins listed 1, 2, 3. Drawn from above with the marking side up: pin 1 lower left, pin 2 lower right, pin 3 alone at the top.
Basis for the pin order: onsemi BSS84/D Rev. 5, PDF page 1: pin table (1 Gate, 2 Source, 3 Drain) and marking diagram.

## Sources
1. onsemi BSS84 P-Channel Enhancement Mode Field-Effect Transistor, BSS84/D Rev. 5, October 2021, PDF pages 1 to 3. https://www.onsemi.com/pdf/datasheet/bss84-d.pdf. Accessed 2026-12.

## Pin table
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | G | Gate | Gate | signal |
| 2 | S | Source of the P-channel MOSFET, normally the more positive side | Source des P-Kanal-MOSFET, normalerweise die positivere Seite | signal |
| 3 | D | Drain | Drain | signal |

## Cross-check
The existing `sot23` item lists BSS84 as G, S, D from onsemi BSS84/D Rev. 5 and Diodes DS30149; this record agrees (onsemi sheet re-read). No contradiction.

## Choices
P-channel values are magnitudes (sheet: VDSS -50 V, ID -0.13 A, VGS(th) -0.8 to -2 V, RDS(on) at VGS = -5 V). Logic level by the catalog rule (RDS(on) specified at 5 V or below): RDS(on) only at -5 V. ID and PD at TA = 25 °C on the minimum pad (note 1).

## Specs
Values as in the YAML (limits without typ; P-channel values are magnitudes). Page numbers are PDF pages of the file downloaded 2026-12.

| param | value | condition | page/table |
| --- | --- | --- | --- |
| type | P-channel enhancement MOSFET, logic level |  | PDF p1 title (P-channel), p2 RDS(on) at -5 V |
| marking | SP |  | PDF p1 marking diagram (SP = specific device code) |
| vds | max 50 V |  | onsemi BSS84/D Rev. 5, PDF page 2, Absolute Maximum Ratings (VDSS -50 V) |
| vgs | max 20 V | ± (either polarity) | onsemi BSS84/D Rev. 5, PDF page 2, Absolute Maximum Ratings (VGSS) |
| id | max 0.13 A | TA = 25 °C, continuous, minimum pad (note 1) | onsemi BSS84/D Rev. 5, PDF page 2, Absolute Maximum Ratings (ID -0.13 A) |
| ptot | max 0.36 W | TA = 25 °C, minimum pad (note 1) | onsemi BSS84/D Rev. 5, PDF page 2, Absolute Maximum Ratings (PD) |
| tj | max 150 °C |  | onsemi BSS84/D Rev. 5, PDF page 2, Absolute Maximum Ratings (TJ, TSTG -55 to +150 °C) |
| vgs_th | min 0.8 V, typ 1.7 V, max 2 V | VDS = VGS, ID = -1 mA | PDF p2 ON CHARACTERISTICS (VGS(th) -0.8 / -1.7 / -2 V) |
| rds_on | typ 1.2 Ω, max 10 Ω | VGS = -5 V, ID = -0.1 A | PDF p2 ON CHARACTERISTICS (RDS(on)) |
| qg | typ 0.9 nC, max 1.3 nC | VGS = -5 V, VDS = -25 V, ID = -0.1 A | PDF p3 SWITCHING CHARACTERISTICS (Qg) |
