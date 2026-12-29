# Intel 8048 / 8035 (MCS-48, DIP-40)

Classic controller for keyboards and embedded systems. The 8035 fetches its program from external memory, while the 8048 includes mask ROM.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. EA selects external code memory. /PSEN is its read strobe. The pins on port 2 are split into two banks on either side of port 1.

## Evidence

Intel MCS-48 Microcomputer User’s Manual, 8048/8748/8035 pin configuration

- <https://mark-ogden.uk/files/intel/publications/98-270B%20MCS-48%20Microcomputer%20Users%20Manual-Jul77.pdf>

Signal names and package numbers cross-checked against 8048 in the [KiCad symbol library](https://gitlab.com/kicad/libraries/kicad-symbols/-/tree/9.0.0).

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | T0 | Test input | signal |
| 2 | XTAL1 | Oscillator input | signal |
| 3 | XTAL2 | Oscillator output | signal |
| 4 | /RESET | Reset, active low | signal |
| 5 | /SS | Single step control | signal |
| 6 | /INT | Interrupt request, active low | signal |
| 7 | EA | External program memory access | signal |
| 8 | /RD | Read strobe, active low | signal |
| 9 | /PSEN | Program memory read strobe | signal |
| 10 | /WR | Write strobe, active low | signal |
| 11 | ALE | Address latch strobe | signal |
| 12 | DB0 | Data bus bit 0 | data |
| 13 | DB1 | Data bus bit 1 | data |
| 14 | DB2 | Data bus bit 2 | data |
| 15 | DB3 | Data bus bit 3 | data |
| 16 | DB4 | Data bus bit 4 | data |
| 17 | DB5 | Data bus bit 5 | data |
| 18 | DB6 | Data bus bit 6 | data |
| 19 | DB7 | Data bus bit 7 | data |
| 20 | VSS | Ground | ground |
| 21 | P20 | Port 2, bit 0 | io |
| 22 | P21 | Port 2, bit 1 | io |
| 23 | P22 | Port 2, bit 2 | io |
| 24 | P23 | Port 2, bit 3 | io |
| 25 | PROG | Port expander strobe | signal |
| 26 | VDD | Positive supply | power |
| 27 | P10 | Port 1, bit 0 | io |
| 28 | P11 | Port 1, bit 1 | io |
| 29 | P12 | Port 1, bit 2 | io |
| 30 | P13 | Port 1, bit 3 | io |
| 31 | P14 | Port 1, bit 4 | io |
| 32 | P15 | Port 1, bit 5 | io |
| 33 | P16 | Port 1, bit 6 | io |
| 34 | P17 | Port 1, bit 7 | io |
| 35 | P24 | Port 2, bit 4 | io |
| 36 | P25 | Port 2, bit 5 | io |
| 37 | P26 | Port 2, bit 6 | io |
| 38 | P27 | Port 2, bit 7 | io |
| 39 | T1 | Test input | signal |
| 40 | VCC | Positive supply | power |

## Key data

- type — 8-bit microcontroller
- interface — MCS-48
