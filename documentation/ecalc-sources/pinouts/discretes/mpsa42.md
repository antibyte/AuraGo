# mpsa42 — MPSA42 (TO-92)

Kind: authoritative maker document (onsemi), cross-checked by Diotec
Pins: 3; types: signal 3 (all variants)

## Pins
Names follow the datasheets (C collector, B base, E emitter). Every pin is `signal`, like the BJT variants of the generic `to92` item.

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | `E` | Emitter | Emitter | signal |
| 2 | `B` | Base | Basis | signal |
| 3 | `C` | Collector | Kollektor | signal |

## View
Shape `to`, package `to92`: seen from the front, flat side towards the viewer, leads pointing down, pins numbered 1, 2, 3 from left to right, the same drawing as the generic `to92` examples item. Basis: onsemi MPSA42/D page 1 shows the symbol with 3 COLLECTOR, 2 BASE, 1 EMITTER and the TO-92 drawing (straight and bent lead); I rendered pages 2 and 3 of the PDF to images; Diotec page 1 symbol E (1), B (2), C (3).

## Sources
1. onsemi, MPSA42, MPSA43 High Voltage Transistors NPN Silicon, MPSA42/D, Rev. 8 (February 2013). https://www.onsemi.com/pdf/datasheet/mpsa42-d.pdf (accessed 2026-12). PDF pages 2 and 3 (sheet pages 1 and 2; the first PDF page is a notice page).
2. Diotec Semiconductor, MPSA42 | MPSA44, version 2026-03-30. https://diotec.com/request/datasheet/mpsa42.pdf (accessed 2026-12). Page 1.

## Cross-check
E-B-C in both documents.

## Choices
- hFE only has a minimum in the sheet (40 at 10 mA); the 1 mA and 30 mA rows are not used.
- MPSA43 (200 V) not a variant: it is a different voltage class of the same sheet and not in the part list.

## Specs
All values from onsemi MPSA42/D Rev. 8; PDF page numbers are one higher than the sheet page numbers.

| Param | Value | Condition | Source (page / table) |
| --- | --- | --- | --- |
| type | NPN transistor |  | onsemi MPSA42/D Rev. 8 (February 2013), p. 1 title NPN Silicon |
| complement | MPSA92 |  | Diotec MPSA42 | MPSA44, p. 1 'Recommended complementary PNP transistors' MPSA92 |
| vceo | 300 V |  | onsemi MPSA42/D Rev. 8 (February 2013), p. 1 Maximum ratings, MPSA42 |
| vcbo | 300 V |  | onsemi MPSA42/D Rev. 8 (February 2013), p. 1 Maximum ratings, MPSA42 |
| vebo | 6 V |  | onsemi MPSA42/D Rev. 8 (February 2013), p. 1 Maximum ratings |
| ic | 500 mA |  | onsemi MPSA42/D Rev. 8 (February 2013), p. 1 Maximum ratings, IC continuous |
| ptot | 625 mW | TA = 25 °C | onsemi MPSA42/D Rev. 8 (February 2013), p. 1 Maximum ratings, PD |
| tj | 150 °C |  | onsemi MPSA42/D Rev. 8 (February 2013), p. 1 Maximum ratings, TJ, Tstg -55 to +150 °C |
| hfe | min. 40 | IC = 10 mA, VCE = 10 V | onsemi MPSA42/D Rev. 8 (February 2013), p. 2 ON CHARACTERISTICS, hFE (no maximum printed) |
| vce_sat | 500 mV | IC = 20 mA, IB = 2 mA | onsemi MPSA42/D Rev. 8 (February 2013), p. 2 ON CHARACTERISTICS, VCE(sat), MPSA42 |
| ft | min. 50 MHz | IC = 10 mA, VCE = 20 V, f = 100 MHz | onsemi MPSA42/D Rev. 8 (February 2013), p. 2 SMALL-SIGNAL CHARACTERISTICS, fT |

## Unverified / weak
None.
