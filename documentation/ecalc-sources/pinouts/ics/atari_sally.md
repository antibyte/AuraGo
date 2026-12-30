# Atari 6502C Sally

Sally lets ANTIC stop the processor for display DMA. Atari also used this modified 6502 alongside MARIA in the 7800.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. SALLY has R/W on both sides of /HALT. The 7800 PAL drawing uses pin 34 for R/W. The 800XL and XE manuals show R/W on 36. Their board connections are listed separately. A standard 6502 lacks /HALT and the second R/W signal.

## Evidence

Checked 2026-12-30. Atari 8-Bit FAQ, section 1.12.1. Atari 800XL Field Service Manual, fig. 1-3. Atari XE service manual and 7800 schematic.

- <https://seriouscomputerist.atariverse.com/media/pdf/book/Atari%208-Bit%20FAQ%20%28A4%29.pdf#page=46>
- <https://blog.3b2.sk/igi/Data/Atari/800XE/xefsm.pdf#page=11>
- <https://hardwarecomputerist.atariverse.com/media/pdf/manual/Atari%20800XL%20-%20Service%20%28Rev.%202%29.pdf#page=13>
- <https://retrotechwiki.com/images/a/ab/Atari_7800_Schematic_Diagram_C025231-001.pdf#page=1>
- <https://oldcrap.org/document/atari-console-7800-schematics-pal/>

## Pin-compatible positions

- C014806 / UM6502I — DIP-40
- C014806 (800XL) — DIP-40. Atari’s 800XL drawing (figure 1-3) leaves 7 and 34 unused. The labels apply to the connections in that drawing. Avoid wiring these two positions to a fixed level.
- C014806 (130XE) — DIP-40. The XE diagram (figure 1-5) identifies SYNC on pin 7, with R/W on pin 36. NC at 34 describes this diagram only.

## C014806 / UM6502I

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | VSS | Ground | ground |
| 2 | RDY | Ready for data transfer | signal |
| 3 | φ1 | Clock phase | signal |
| 4 | /IRQ | Interrupt request, active low | signal |
| 5 | NC | Unused in this wiring diagram | nc |
| 6 | /NMI | Non-maskable interrupt | signal |
| 7 | SYNC | Opcode fetch indication | signal |
| 8 | VCC | Positive supply | power |
| 9 | A0 | Address bit 0 | data |
| 10 | A1 | Address bit 1 | data |
| 11 | A2 | Address bit 2 | data |
| 12 | A3 | Address bit 3 | data |
| 13 | A4 | Address bit 4 | data |
| 14 | A5 | Address bit 5 | data |
| 15 | A6 | Address bit 6 | data |
| 16 | A7 | Address bit 7 | data |
| 17 | A8 | Address bit 8 | data |
| 18 | A9 | Address bit 9 | data |
| 19 | A10 | Address bit 10 | data |
| 20 | A11 | Address bit 11 | data |
| 21 | VSS | Ground | ground |
| 22 | A12 | Address bit 12 | data |
| 23 | A13 | Address bit 13 | data |
| 24 | A14 | Address bit 14 | data |
| 25 | A15 | Address bit 15 | data |
| 26 | D7 | Data bit 7 | data |
| 27 | D6 | Data bit 6 | data |
| 28 | D5 | Data bit 5 | data |
| 29 | D4 | Data bit 4 | data |
| 30 | D3 | Data bit 3 | data |
| 31 | D2 | Data bit 2 | data |
| 32 | D1 | Data bit 1 | data |
| 33 | D0 | Data bit 0 | data |
| 34 | R/W | Read/write output, also available on the other side of /HALT | signal |
| 35 | /HALT | Suspend CPU for video DMA | signal |
| 36 | R/W | Read/write output, also available on the other side of /HALT | signal |
| 37 | φ0 | Clock input | signal |
| 38 | SO | Set the overflow flag | signal |
| 39 | φ2 | Clock phase | signal |
| 40 | /RES | Reset, active low | signal |

## C014806 (800XL)

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | VSS | Ground | ground |
| 2 | RDY | Ready for data transfer | signal |
| 3 | φ1 | Clock phase | signal |
| 4 | /IRQ | Interrupt request, active low | signal |
| 5 | NC | Unused in this wiring diagram | nc |
| 6 | /NMI | Non-maskable interrupt | signal |
| 7 | NC | Unused in this wiring diagram | nc |
| 8 | VCC | Positive supply | power |
| 9 | A0 | Address bit 0 | data |
| 10 | A1 | Address bit 1 | data |
| 11 | A2 | Address bit 2 | data |
| 12 | A3 | Address bit 3 | data |
| 13 | A4 | Address bit 4 | data |
| 14 | A5 | Address bit 5 | data |
| 15 | A6 | Address bit 6 | data |
| 16 | A7 | Address bit 7 | data |
| 17 | A8 | Address bit 8 | data |
| 18 | A9 | Address bit 9 | data |
| 19 | A10 | Address bit 10 | data |
| 20 | A11 | Address bit 11 | data |
| 21 | VSS | Ground | ground |
| 22 | A12 | Address bit 12 | data |
| 23 | A13 | Address bit 13 | data |
| 24 | A14 | Address bit 14 | data |
| 25 | A15 | Address bit 15 | data |
| 26 | D7 | Data bit 7 | data |
| 27 | D6 | Data bit 6 | data |
| 28 | D5 | Data bit 5 | data |
| 29 | D4 | Data bit 4 | data |
| 30 | D3 | Data bit 3 | data |
| 31 | D2 | Data bit 2 | data |
| 32 | D1 | Data bit 1 | data |
| 33 | D0 | Data bit 0 | data |
| 34 | NC | Unused in this wiring diagram | nc |
| 35 | /HALT | Suspend CPU for video DMA | signal |
| 36 | R/W | Read/write output, also available on the other side of /HALT | signal |
| 37 | φ0 | Clock input | signal |
| 38 | SO | Set the overflow flag | signal |
| 39 | φ2 | Clock phase | signal |
| 40 | /RES | Reset, active low | signal |

## C014806 (130XE)

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | VSS | Ground | ground |
| 2 | RDY | Ready for data transfer | signal |
| 3 | φ1 | Clock phase | signal |
| 4 | /IRQ | Interrupt request, active low | signal |
| 5 | NC | Unused in this wiring diagram | nc |
| 6 | /NMI | Non-maskable interrupt | signal |
| 7 | SYNC | Opcode fetch indication | signal |
| 8 | VCC | Positive supply | power |
| 9 | A0 | Address bit 0 | data |
| 10 | A1 | Address bit 1 | data |
| 11 | A2 | Address bit 2 | data |
| 12 | A3 | Address bit 3 | data |
| 13 | A4 | Address bit 4 | data |
| 14 | A5 | Address bit 5 | data |
| 15 | A6 | Address bit 6 | data |
| 16 | A7 | Address bit 7 | data |
| 17 | A8 | Address bit 8 | data |
| 18 | A9 | Address bit 9 | data |
| 19 | A10 | Address bit 10 | data |
| 20 | A11 | Address bit 11 | data |
| 21 | VSS | Ground | ground |
| 22 | A12 | Address bit 12 | data |
| 23 | A13 | Address bit 13 | data |
| 24 | A14 | Address bit 14 | data |
| 25 | A15 | Address bit 15 | data |
| 26 | D7 | Data bit 7 | data |
| 27 | D6 | Data bit 6 | data |
| 28 | D5 | Data bit 5 | data |
| 29 | D4 | Data bit 4 | data |
| 30 | D3 | Data bit 3 | data |
| 31 | D2 | Data bit 2 | data |
| 32 | D1 | Data bit 1 | data |
| 33 | D0 | Data bit 0 | data |
| 34 | NC | Unused in this wiring diagram | nc |
| 35 | /HALT | Suspend CPU for video DMA | signal |
| 36 | R/W | Read/write output, also available on the other side of /HALT | signal |
| 37 | φ0 | Clock input | signal |
| 38 | SO | Set the overflow flag | signal |
| 39 | φ2 | Clock phase | signal |
| 40 | /RES | Reset, active low | signal |

## Key data

- type — 8-bit processor with DMA halt
- interface — Atari XL / XE · 6502
