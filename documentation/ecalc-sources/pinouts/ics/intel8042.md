# Intel 8042 / 8742 UPI-42 (DIP-40)

Slave microcontroller used to handle keyboard traffic in AT-class PCs. The host exchanges commands and data through a buffered 8-bit port.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. Port functions depend on the firmware. A0 and /CS address the host interface. The pins differ from the 8048 despite the common MCS-48 core.

## Evidence

Intel 8742 Universal Peripheral Interface 290256-001, figure 1, UPI-42

- <https://datasheet.octopart.com/D8742-Intel-datasheet-180112555.pdf>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | T0 | Test input | signal |
| 2 | XTAL1 | Oscillator input | signal |
| 3 | XTAL2 | Oscillator output | signal |
| 4 | /RESET | Reset, active low | signal |
| 5 | /SS | Single step control | signal |
| 6 | /CS | Chip select, active low | signal |
| 7 | EA | External program memory access | signal |
| 8 | /RD | Read strobe, active low | signal |
| 9 | A0 | Address bit 0 | data |
| 10 | /WR | Write strobe, active low | signal |
| 11 | SYNC | Start of a machine cycle | signal |
| 12 | D0 | Data bit 0 | data |
| 13 | D1 | Data bit 1 | data |
| 14 | D2 | Data bit 2 | data |
| 15 | D3 | Data bit 3 | data |
| 16 | D4 | Data bit 4 | data |
| 17 | D5 | Data bit 5 | data |
| 18 | D6 | Data bit 6 | data |
| 19 | D7 | Data bit 7 | data |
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
| 35 | P24/OBF | Port 2.4 or output buffer full | io |
| 36 | P25/IBF | Port 2.5 or inverted input buffer full flag | io |
| 37 | P26/DRQ | Port 2.6 or DMA request | io |
| 38 | P27/DACK | Port 2.7 or DMA acknowledge | io |
| 39 | T1 | Test input | signal |
| 40 | VCC | Positive supply | power |

## Key data

- type — Peripheral controller
- interface — UPI-42
