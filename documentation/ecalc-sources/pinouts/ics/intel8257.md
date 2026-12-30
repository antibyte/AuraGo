# Intel 8257

Four peripherals can request direct transfers between memory and I/O. The 8257 generates addresses and read/write strobes. TC marks the terminal count, while MARK indicates blocks of 128 transfers.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. Only the low address byte has dedicated pins. Latch the high byte from D0–D7 with ADSTB at the start of the DMA cycle. An 8212 can serve as the address latch.

## Evidence

Checked 2026-12-30. Intel Peripheral Design Handbook, 8257/8257-5 p. 1-73. Vintage Intel Microchips, 8257 packages.

- <https://bitsavers.trailing-edge.com/components/intel/_dataBooks/1979_Intel_Peripheral_Design_Handbook.pdf#page=78>
- <https://bitsavers.trailing-edge.com/components/intel/_dataBooks/1979_Intel_Peripheral_Design_Handbook.pdf#page=79>
- <https://www.cpushack.com/wp-content/uploads/2018/06/VintageIntelMicrochipsRev4.pdf#page=1172>
- <https://www.cpushack.com/wp-content/uploads/2018/06/VintageIntelMicrochipsRev4.pdf#page=1170>
- <https://www.cpushack.com/wp-content/uploads/2018/06/VintageIntelMicrochipsRev4.pdf#page=1171>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | /IOR | I/O read | signal |
| 2 | /IOW | I/O write | signal |
| 3 | /MEMR | Memory read | signal |
| 4 | /MEMW | Memory write | signal |
| 5 | MARK | 128-transfer boundary | signal |
| 6 | READY | Peripheral ready input | signal |
| 7 | HLDA | CPU acknowledges bus release | signal |
| 8 | ADSTB | Latch the high address byte | signal |
| 9 | AEN | Address enable output | signal |
| 10 | HRQ | Hold request to CPU | signal |
| 11 | /CS | Chip select, active low | signal |
| 12 | CLK | System clock | signal |
| 13 | RESET | Reset, active high | signal |
| 14 | /DACK2 | DMA acknowledge for channel 2 | signal |
| 15 | /DACK3 | DMA acknowledge for channel 3 | signal |
| 16 | DRQ3 | DMA request for channel 3 | signal |
| 17 | DRQ2 | DMA request for channel 2 | signal |
| 18 | DRQ1 | DMA request for channel 1 | signal |
| 19 | DRQ0 | DMA request for channel 0 | signal |
| 20 | GND | Ground | ground |
| 21 | D7 | Data or upper address byte bit 7 | data |
| 22 | D6 | Data or upper address byte bit 6 | data |
| 23 | D5 | Data or upper address byte bit 5 | data |
| 24 | /DACK1 | DMA acknowledge for channel 1 | signal |
| 25 | /DACK0 | DMA acknowledge for channel 0 | signal |
| 26 | D4 | Data or upper address byte bit 4 | data |
| 27 | D3 | Data or upper address byte bit 3 | data |
| 28 | D2 | Data or upper address byte bit 2 | data |
| 29 | D1 | Data or upper address byte bit 1 | data |
| 30 | D0 | Data or upper address byte bit 0 | data |
| 31 | VCC | Positive supply | power |
| 32 | A0 | Address bit 0 | data |
| 33 | A1 | Address bit 1 | data |
| 34 | A2 | Address bit 2 | data |
| 35 | A3 | Address bit 3 | data |
| 36 | TC | Terminal count | signal |
| 37 | A4 | Address bit 4 | data |
| 38 | A5 | Address bit 5 | data |
| 39 | A6 | Address bit 6 | data |
| 40 | A7 | Address bit 7 | data |

## Key data

- type — Four-channel DMA controller
- interface — MCS-80 · MCS-85
