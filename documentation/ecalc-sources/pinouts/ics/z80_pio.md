# Zilog Z80 PIO / Z8420 (DIP-40)

Z80 parallel interface with two programmable 8-bit ports. DIP-40, top view. B/A selects a port. C/D selects its control or data register. Each port has its own ready and strobe pair.

## Evidence

- [Zilog Z80 Family Product Specifications Handbook (February 1984), p. 45, Fig. 2, Pin Assignments and pin descriptions](https://bitsavers.trailing-edge.com/components/zilog/z80/Z80_Family_Product_Specifications_Handbook_Feb84.pdf)

## Pin assignment

Top view with notch or index at the top. Numbering starts at the upper left and runs counterclockwise.

| Pin | Label | Function | Type |
| --- | --- | --- | --- |
| 1 | D2 | Data bus bit 2 | data |
| 2 | D7 | Data bus bit 7 | data |
| 3 | D6 | Data bus bit 6 | data |
| 4 | /CE | Chip enable, active low | signal |
| 5 | C/D | Control high, data low | signal |
| 6 | B/A | Port B high, port A low | signal |
| 7 | A7 | Port A, bit 7 | io |
| 8 | A6 | Port A, bit 6 | io |
| 9 | A5 | Port A, bit 5 | io |
| 10 | A4 | Port A, bit 4 | io |
| 11 | GND | Ground | ground |
| 12 | A3 | Port A, bit 3 | io |
| 13 | A2 | Port A, bit 2 | io |
| 14 | A1 | Port A, bit 1 | io |
| 15 | A0 | Port A, bit 0 | io |
| 16 | /ASTB | Port A strobe, active low | signal |
| 17 | /BSTB | Port B strobe, active low | signal |
| 18 | ARDY | Port A ready output | signal |
| 19 | D0 | Data bus bit 0 | data |
| 20 | D1 | Data bus bit 1 | data |
| 21 | BRDY | Port B ready output | signal |
| 22 | IEO | Interrupt enable to next device | signal |
| 23 | /INT | Maskable interrupt request, active low | signal |
| 24 | IEI | Interrupt enable from preceding device | signal |
| 25 | CLK | System clock input | signal |
| 26 | +5V | 5 V supply | power |
| 27 | B0 | Port B, bit 0 | io |
| 28 | B1 | Port B, bit 1 | io |
| 29 | B2 | Port B, bit 2 | io |
| 30 | B3 | Port B, bit 3 | io |
| 31 | B4 | Port B, bit 4 | io |
| 32 | B5 | Port B, bit 5 | io |
| 33 | B6 | Port B, bit 6 | io |
| 34 | B7 | Port B, bit 7 | io |
| 35 | /RD | Read strobe, active low | signal |
| 36 | /IORQ | I/O request, active low | signal |
| 37 | /M1 | First machine cycle, active low | signal |
| 38 | D5 | Data bus bit 5 | data |
| 39 | D4 | Data bus bit 4 | data |
| 40 | D3 | Data bus bit 3 | data |

## Key data

- type — Parallel I/O
