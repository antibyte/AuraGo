# Intel 8080A (DIP-40)

8-bit processor with separate address and data buses, as used in the Altair 8800.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. This CPU needs a two-phase clock and three supply rails. Pin 11 is −5 V, pin 20 is +5 V and pin 28 is +12 V. Observe the power sequencing in the data sheet.

## Evidence

Intel 8080A data sheet, Pin Configuration

- <https://deramp.com/downloads/intel/8080%20Data%20Sheet.pdf>

Signal names and package numbers cross-checked against 8080A in the [KiCad symbol library](https://gitlab.com/kicad/libraries/kicad-symbols/-/tree/9.0.0).

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | A10 | Address bit 10 | data |
| 2 | GND | Ground | ground |
| 3 | D4 | Data bit 4 | data |
| 4 | D5 | Data bit 5 | data |
| 5 | D6 | Data bit 6 | data |
| 6 | D7 | Data bit 7 | data |
| 7 | D3 | Data bit 3 | data |
| 8 | D2 | Data bit 2 | data |
| 9 | D1 | Data bit 1 | data |
| 10 | D0 | Data bit 0 | data |
| 11 | -5V | −5 V bias supply | power |
| 12 | RESET | Reset input | signal |
| 13 | HOLD | Bus hold request | signal |
| 14 | INT | Interrupt request | signal |
| 15 | φ2 | Clock phase | signal |
| 16 | INTE | Interrupt enable status | signal |
| 17 | DBIN | Data bus input enable | signal |
| 18 | /WR | Write strobe, active low | signal |
| 19 | SYNC | Start of a machine cycle | signal |
| 20 | +5V | +5 V supply | power |
| 21 | HLDA | Bus hold acknowledge | signal |
| 22 | φ1 | Clock phase | signal |
| 23 | READY | Ready for data transfer | signal |
| 24 | WAIT | Wait state indicator | signal |
| 25 | A0 | Address bit 0 | data |
| 26 | A1 | Address bit 1 | data |
| 27 | A2 | Address bit 2 | data |
| 28 | +12V | +12 V supply | power |
| 29 | A3 | Address bit 3 | data |
| 30 | A4 | Address bit 4 | data |
| 31 | A5 | Address bit 5 | data |
| 32 | A6 | Address bit 6 | data |
| 33 | A7 | Address bit 7 | data |
| 34 | A8 | Address bit 8 | data |
| 35 | A9 | Address bit 9 | data |
| 36 | A15 | Address bit 15 | data |
| 37 | A12 | Address bit 12 | data |
| 38 | A13 | Address bit 13 | data |
| 39 | A14 | Address bit 14 | data |
| 40 | A11 | Address bit 11 | data |

## Key data

- type — 8-bit processor
- interface — MCS-80
