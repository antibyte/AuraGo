# Intel 8279 (DIP-40)

Multiplexes a keyboard matrix and an LED display. Key events are buffered for the processor.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. SL0 to SL3 scan the matrix. RL0 and RL1 sit across the notch from RL2 and RL3. /BD blanks all digits.

## Evidence

Intel 8279/8279-5, Programmable Keyboard/Display Interface, figure 2

- <https://www.plzi.com/retro/Primer/comp/8279.pdf>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | RL2 | Keyboard return line 2 | io |
| 2 | RL3 | Keyboard return line 3 | io |
| 3 | CLK | System clock | signal |
| 4 | IRQ | Interrupt request | signal |
| 5 | RL4 | Keyboard return line 4 | io |
| 6 | RL5 | Keyboard return line 5 | io |
| 7 | RL6 | Keyboard return line 6 | io |
| 8 | RL7 | Keyboard return line 7 | io |
| 9 | RESET | Reset input | signal |
| 10 | /RD | Read strobe, active low | signal |
| 11 | /WR | Write strobe, active low | signal |
| 12 | DB0 | Data bus bit 0 | data |
| 13 | DB1 | Data bus bit 1 | data |
| 14 | DB2 | Data bus bit 2 | data |
| 15 | DB3 | Data bus bit 3 | data |
| 16 | DB4 | Data bus bit 4 | data |
| 17 | DB5 | Data bus bit 5 | data |
| 18 | DB6 | Data bus bit 6 | data |
| 19 | DB7 | Data bus bit 7 | data |
| 20 | VSS | Ground | ground |
| 21 | A0 | Address bit 0 | data |
| 22 | /CS | Chip select, active low | signal |
| 23 | /BD | Blank display | signal |
| 24 | OUTA3 | Display bank A, bit 3 | data |
| 25 | OUTA2 | Display bank A, bit 2 | data |
| 26 | OUTA1 | Display bank A, bit 1 | data |
| 27 | OUTA0 | Display bank A, bit 0 | data |
| 28 | OUTB3 | Display bank B, bit 3 | data |
| 29 | OUTB2 | Display bank B, bit 2 | data |
| 30 | OUTB1 | Display bank B, bit 1 | data |
| 31 | OUTB0 | Display bank B, bit 0 | data |
| 32 | SL0 | Scan line 0 | signal |
| 33 | SL1 | Scan line 1 | signal |
| 34 | SL2 | Scan line 2 | signal |
| 35 | SL3 | Scan line 3 | signal |
| 36 | SHIFT | Shift modifier input | signal |
| 37 | CNTL/STB | Control key or data strobe | signal |
| 38 | RL0 | Keyboard return line 0 | io |
| 39 | RL1 | Keyboard return line 1 | io |
| 40 | VCC | Positive supply | power |

## Key data

- type — Keyboard and display controller
- interface — MCS-85
