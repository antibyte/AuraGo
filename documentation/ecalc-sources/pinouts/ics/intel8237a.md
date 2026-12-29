# Intel 8237A DMA (DIP-40)

Four-channel DMA controller for direct transfers between memory and peripherals in the IBM PC family.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. Intel recommends tying pin 5 to VCC. During a transfer DB0 to DB7 briefly carry the upper address byte, strobed by ADSTB.

## Evidence

Intel 8237A 231466-005, figure 2 and table 1

- <https://pdos.csail.mit.edu/6.828/2008/readings/hardware/8237A.pdf>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | /IOR | I/O read strobe | signal |
| 2 | /IOW | I/O write strobe | signal |
| 3 | /MEMR | Memory read strobe | signal |
| 4 | /MEMW | Memory write strobe | signal |
| 5 | PIN5 | Hold at logic high, Intel recommends VCC | power |
| 6 | READY | Ready for data transfer | signal |
| 7 | HLDA | Bus hold acknowledge | signal |
| 8 | ADSTB | Latch upper address byte | signal |
| 9 | AEN | Address enable | signal |
| 10 | HRQ | Hold request to CPU | signal |
| 11 | /CS | Chip select, active low | signal |
| 12 | CLK | System clock | signal |
| 13 | RESET | Reset input | signal |
| 14 | DACK2 | DMA acknowledge 2 | signal |
| 15 | DACK3 | DMA acknowledge 3 | signal |
| 16 | DREQ3 | DMA request 3 | signal |
| 17 | DREQ2 | DMA request 2 | signal |
| 18 | DREQ1 | DMA request 1 | signal |
| 19 | DREQ0 | DMA request 0 | signal |
| 20 | VSS | Ground | ground |
| 21 | DB7 | Data bus bit 7 | data |
| 22 | DB6 | Data bus bit 6 | data |
| 23 | DB5 | Data bus bit 5 | data |
| 24 | DACK1 | DMA acknowledge 1 | signal |
| 25 | DACK0 | DMA acknowledge 0 | signal |
| 26 | DB4 | Data bus bit 4 | data |
| 27 | DB3 | Data bus bit 3 | data |
| 28 | DB2 | Data bus bit 2 | data |
| 29 | DB1 | Data bus bit 1 | data |
| 30 | DB0 | Data bus bit 0 | data |
| 31 | VCC | Positive supply | power |
| 32 | A0 | Address bit 0 | data |
| 33 | A1 | Address bit 1 | data |
| 34 | A2 | Address bit 2 | data |
| 35 | A3 | Address bit 3 | data |
| 36 | /EOP | End of process | signal |
| 37 | A4 | Address bit 4 | data |
| 38 | A5 | Address bit 5 | data |
| 39 | A6 | Address bit 6 | data |
| 40 | A7 | Address bit 7 | data |

## Key data

- type — DMA controller
- interface — 4 × DMA
