# Atari ANTIC (DIP-40)

ANTIC fetches instructions and screen data using DMA and passes the pixel information to the graphics chip on AN0 to AN2.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. A11 is on pin 22, across the package from A10 and A12. Check /HALT and RDY separately when diagnosing a stalled processor.

## Evidence

Atari 800XL Field Service Manual, Rev. 2, figure 1-4

- <https://hardwarecomputerist.atariverse.com/media/pdf/manual/Atari%20800XL%20-%20Service%20%28Rev.%202%29.pdf>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | VSS | Ground | ground |
| 2 | AN0 | ANTIC to GTIA data 0 | data |
| 3 | AN1 | ANTIC to GTIA data 1 | data |
| 4 | /LP | Light pen input | signal |
| 5 | AN2 | ANTIC to GTIA data 2 | data |
| 6 | /RNMI | System reset interrupt input | signal |
| 7 | /NMI | Non-maskable interrupt | signal |
| 8 | /REF | Refresh cycle | signal |
| 9 | /HALT | Processor halt, active low | signal |
| 10 | A3 | Address bit 3 | data |
| 11 | A2 | Address bit 2 | data |
| 12 | A1 | Address bit 1 | data |
| 13 | A0 | Address bit 0 | data |
| 14 | R/W | Read high, write low | signal |
| 15 | RDY | Ready for data transfer | signal |
| 16 | A10 | Address bit 10 | data |
| 17 | A12 | Address bit 12 | data |
| 18 | A13 | Address bit 13 | data |
| 19 | A14 | Address bit 14 | data |
| 20 | A15 | Address bit 15 | data |
| 21 | VCC | Positive supply | power |
| 22 | A11 | Address bit 11 | data |
| 23 | A9 | Address bit 9 | data |
| 24 | A8 | Address bit 8 | data |
| 25 | A7 | Address bit 7 | data |
| 26 | A6 | Address bit 6 | data |
| 27 | A5 | Address bit 5 | data |
| 28 | A4 | Address bit 4 | data |
| 29 | φ2 | Clock phase | signal |
| 30 | D0 | Data bit 0 | data |
| 31 | D1 | Data bit 1 | data |
| 32 | D2 | Data bit 2 | data |
| 33 | D3 | Data bit 3 | data |
| 34 | φ0 | Clock input | signal |
| 35 | Fφ0 | Fast phase zero clock | signal |
| 36 | /RST | Reset, active low | signal |
| 37 | D7 | Data bit 7 | data |
| 38 | D6 | Data bit 6 | data |
| 39 | D5 | Data bit 5 | data |
| 40 | D4 | Data bit 4 | data |

## Key data

- type — Display list processor
- interface — Atari 8-bit / GTIA
