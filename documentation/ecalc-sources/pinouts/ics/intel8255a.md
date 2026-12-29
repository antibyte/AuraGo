# Intel 8255A PPI (DIP-40)

Programmable parallel interface with 24 lines for keyboards, printers and expansion cards.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. Port C splits into two groups of four. Handshake modes use some of these pins for control, so check the mode word first.

## Evidence

Intel 8255A/8255A-5 Programmable Peripheral Interface, figure 2

- <https://www.mfa-8085.de/wp-content/uploads/2026/08/Datenblatt_8255A.pdf>

Signal names and package numbers cross-checked against 8255A in the [KiCad symbol library](https://gitlab.com/kicad/libraries/kicad-symbols/-/tree/9.0.0).

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | PA3 | Port A, bit 3 | io |
| 2 | PA2 | Port A, bit 2 | io |
| 3 | PA1 | Port A, bit 1 | io |
| 4 | PA0 | Port A, bit 0 | io |
| 5 | /RD | Read strobe, active low | signal |
| 6 | /CS | Chip select, active low | signal |
| 7 | GND | Ground | ground |
| 8 | A1 | Address bit 1 | data |
| 9 | A0 | Address bit 0 | data |
| 10 | PC7 | Port C, bit 7 | io |
| 11 | PC6 | Port C, bit 6 | io |
| 12 | PC5 | Port C, bit 5 | io |
| 13 | PC4 | Port C, bit 4 | io |
| 14 | PC0 | Port C, bit 0 | io |
| 15 | PC1 | Port C, bit 1 | io |
| 16 | PC2 | Port C, bit 2 | io |
| 17 | PC3 | Port C, bit 3 | io |
| 18 | PB0 | Port B, bit 0 | io |
| 19 | PB1 | Port B, bit 1 | io |
| 20 | PB2 | Port B, bit 2 | io |
| 21 | PB3 | Port B, bit 3 | io |
| 22 | PB4 | Port B, bit 4 | io |
| 23 | PB5 | Port B, bit 5 | io |
| 24 | PB6 | Port B, bit 6 | io |
| 25 | PB7 | Port B, bit 7 | io |
| 26 | VCC | Positive supply | power |
| 27 | D7 | Data bit 7 | data |
| 28 | D6 | Data bit 6 | data |
| 29 | D5 | Data bit 5 | data |
| 30 | D4 | Data bit 4 | data |
| 31 | D3 | Data bit 3 | data |
| 32 | D2 | Data bit 2 | data |
| 33 | D1 | Data bit 1 | data |
| 34 | D0 | Data bit 0 | data |
| 35 | RESET | Reset input | signal |
| 36 | /WR | Write strobe, active low | signal |
| 37 | PA7 | Port A, bit 7 | io |
| 38 | PA6 | Port A, bit 6 | io |
| 39 | PA5 | Port A, bit 5 | io |
| 40 | PA4 | Port A, bit 4 | io |

## Key data

- type — Parallel interface
- interface — 3 × 8 Bit
