# Zilog Z80 CTC / Z8430 (DIP-28)

Four programmable Z80 counter and timer channels. DIP-28, top view. All four channels have a clock or trigger input. Only channels 0 through 2 have an external zero-count output.

## Evidence

- [Zilog Z80 Family Product Specifications Handbook (February 1984), p. 59, Fig. 2, Pin Assignments and pin descriptions](https://bitsavers.trailing-edge.com/components/zilog/z80/Z80_Family_Product_Specifications_Handbook_Feb84.pdf)

## Pin assignment

Top view with notch or index at the top. Numbering starts at the upper left and runs counterclockwise.

| Pin | Label | Function | Type |
| --- | --- | --- | --- |
| 1 | D4 | Data bus bit 4 | data |
| 2 | D5 | Data bus bit 5 | data |
| 3 | D6 | Data bus bit 6 | data |
| 4 | D7 | Data bus bit 7 | data |
| 5 | GND | Ground | ground |
| 6 | /RD | Read strobe, active low | signal |
| 7 | ZC/TO0 | Channel 0, zero count or timer output | signal |
| 8 | ZC/TO1 | Channel 1, zero count or timer output | signal |
| 9 | ZC/TO2 | Channel 2, zero count or timer output | signal |
| 10 | /IORQ | I/O request, active low | signal |
| 11 | IEO | Interrupt enable to next device | signal |
| 12 | /INT | Maskable interrupt request, active low | signal |
| 13 | IEI | Interrupt enable from preceding device | signal |
| 14 | /M1 | First machine cycle, active low | signal |
| 15 | CLK | System clock input | signal |
| 16 | /CE | Chip enable, active low | signal |
| 17 | /RESET | Reset, active low | signal |
| 18 | CS0 | Channel select bit 0 | signal |
| 19 | CS1 | Channel select bit 1 | signal |
| 20 | CLK/TRG3 | Channel 3, clock or trigger input | signal |
| 21 | CLK/TRG2 | Channel 2, clock or trigger input | signal |
| 22 | CLK/TRG1 | Channel 1, clock or trigger input | signal |
| 23 | CLK/TRG0 | Channel 0, clock or trigger input | signal |
| 24 | +5V | 5 V supply | power |
| 25 | D0 | Data bus bit 0 | data |
| 26 | D1 | Data bus bit 1 | data |
| 27 | D2 | Data bus bit 2 | data |
| 28 | D3 | Data bus bit 3 | data |

## Key data

- type — Counter/timer
