# Zilog Z80 DMA / Z8410 (DIP-40)

Moves or searches blocks of data on the Z80 bus without a CPU instruction for each byte.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. The bus grant chain uses /BAI and /BAO. The interrupt chain uses IEI and IEO. /CE/WAIT changes its role when the DMA controller owns the bus.

## Evidence

Zilog Z8410 Z80 DMA, 1982 Zilog Data Book, figure 2

- <https://www.retrodocs.fr/wp-content/uploads/pdf/Zilog-Z8410.pdf>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | A5 | Address bit 5 | data |
| 2 | A4 | Address bit 4 | data |
| 3 | A3 | Address bit 3 | data |
| 4 | A2 | Address bit 2 | data |
| 5 | A1 | Address bit 1 | data |
| 6 | A0 | Address bit 0 | data |
| 7 | CLK | System clock | signal |
| 8 | /WR | Write strobe, active low | signal |
| 9 | /RD | Read strobe, active low | signal |
| 10 | /IORQ | I/O request | signal |
| 11 | +5V | +5 V supply | power |
| 12 | /MREQ | Memory request | signal |
| 13 | /BAO | Bus acknowledge out | signal |
| 14 | /BAI | Bus acknowledge in | signal |
| 15 | /BUSREQ | Bus request | signal |
| 16 | /CE/WAIT | Chip enable or wait | signal |
| 17 | A15 | Address bit 15 | data |
| 18 | A14 | Address bit 14 | data |
| 19 | A13 | Address bit 13 | data |
| 20 | A12 | Address bit 12 | data |
| 21 | A11 | Address bit 11 | data |
| 22 | A10 | Address bit 10 | data |
| 23 | A9 | Address bit 9 | data |
| 24 | A8 | Address bit 8 | data |
| 25 | RDY | Ready for data transfer | signal |
| 26 | /M1 | First machine cycle | signal |
| 27 | D7 | Data bit 7 | data |
| 28 | D6 | Data bit 6 | data |
| 29 | D5 | Data bit 5 | data |
| 30 | GND | Ground | ground |
| 31 | D4 | Data bit 4 | data |
| 32 | D3 | Data bit 3 | data |
| 33 | D2 | Data bit 2 | data |
| 34 | D1 | Data bit 1 | data |
| 35 | D0 | Data bit 0 | data |
| 36 | IEO | Interrupt chain output | signal |
| 37 | /INT/PULSE | Interrupt or pulse output | signal |
| 38 | IEI | Interrupt chain input | signal |
| 39 | A7 | Address bit 7 | data |
| 40 | A6 | Address bit 6 | data |

## Key data

- type — DMA controller
- interface — Z80
