# Zilog Z80 SIO/2 / Z8442 (DIP-40)

Dual synchronous and asynchronous serial controller for the Z80. DIP-40, top view. This is the SIO/2 pin map. Channel B has separate receive and transmit clocks at pins 28 and 27. The SIO/0 and SIO/1 use different connections.

## Evidence

- [Zilog Z80 Family Product Specifications Handbook (February 1984), p. 71, Fig. 2, Pin Assignments and pin descriptions](https://bitsavers.trailing-edge.com/components/zilog/z80/Z80_Family_Product_Specifications_Handbook_Feb84.pdf)

## Pin assignment

Top view with notch or index at the top. Numbering starts at the upper left and runs counterclockwise.

| Pin | Label | Function | Type |
| --- | --- | --- | --- |
| 1 | D1 | Data bus bit 1 | data |
| 2 | D3 | Data bus bit 3 | data |
| 3 | D5 | Data bus bit 5 | data |
| 4 | D7 | Data bus bit 7 | data |
| 5 | /INT | Maskable interrupt request, active low | signal |
| 6 | IEI | Interrupt enable from preceding device | signal |
| 7 | IEO | Interrupt enable to next device | signal |
| 8 | /M1 | First machine cycle, active low | signal |
| 9 | +5V | 5 V supply | power |
| 10 | W/RDYA | Wait or ready, channel A | signal |
| 11 | /SYNCA | Synchronisation, channel A | signal |
| 12 | RxDA | Receive data, channel A | data |
| 13 | /RxCA | Receiver clock, channel A | signal |
| 14 | /TxCA | Transmitter clock, channel A | signal |
| 15 | TxDA | Transmit data, channel A | data |
| 16 | /DTRA | Data terminal ready, active low, channel A | signal |
| 17 | /RTSA | Request to send, active low, channel A | signal |
| 18 | /CTSA | Clear to send, active low, channel A | signal |
| 19 | /DCDA | Data carrier detect, active low, channel A | signal |
| 20 | CLK | System clock input | signal |
| 21 | /RESET | Reset, active low | signal |
| 22 | /DCDB | Data carrier detect, active low, channel B | signal |
| 23 | /CTSB | Clear to send, active low, channel B | signal |
| 24 | /RTSB | Request to send, active low, channel B | signal |
| 25 | /DTRB | Data terminal ready, active low, channel B | signal |
| 26 | TxDB | Transmit data, channel B | data |
| 27 | /TxCB | Transmitter clock, channel B | signal |
| 28 | /RxCB | Receiver clock, channel B | signal |
| 29 | RxDB | Receive data, channel B | data |
| 30 | W/RDYB | Wait or ready, channel B | signal |
| 31 | GND | Ground | ground |
| 32 | /RD | Read strobe, active low | signal |
| 33 | C/D | Control high, data low | signal |
| 34 | B/A | Port B high, port A low | signal |
| 35 | /CE | Chip enable, active low | signal |
| 36 | /IORQ | I/O request, active low | signal |
| 37 | D6 | Data bus bit 6 | data |
| 38 | D4 | Data bus bit 4 | data |
| 39 | D2 | Data bus bit 2 | data |
| 40 | D0 | Data bus bit 0 | data |

## Key data

- type — Serial I/O
