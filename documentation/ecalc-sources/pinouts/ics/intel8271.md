# Intel 8271

The original Acorn DFS interface pairs an Intel 8271 with the BBC Micro. Its command registers control drive selection, head motion, formatting and data transfer.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. Pin 4 resets the chip when high. The data separator feeds the controller at pins 26 and 27. Check the drive interface logic before comparing with a WD1770-based upgrade.

## Evidence

Checked 2026-12-30. Intel 8271 / 8271-6 Programmable Floppy Disk Controller, Fig. 2 and table 1. Intel Peripheral Design Handbook. Vintage Intel package identification.

- <https://www.theoddys.com/acorn/semiconductor_datasheets/D8271.pdf#page=1>
- <https://www.theoddys.com/acorn/semiconductor_datasheets/D8271.pdf#page=2>
- <https://www.theoddys.com/acorn/semiconductor_datasheets/D8271.pdf#page=3>
- <https://bitsavers.trailing-edge.com/components/intel/_dataBooks/1979_Intel_Peripheral_Design_Handbook.pdf#page=113>
- <https://www.cpushack.com/wp-content/uploads/2018/06/VintageIntelMicrochipsRev4.pdf#page=1184>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | FAULT-RST/OP0 | Drive fault reset or optional output | signal |
| 2 | SEL0 | Drive select 0 | signal |
| 3 | CLK | Controller clock | signal |
| 4 | RESET | Reset when high | signal |
| 5 | /READY1 | Ready from drive 1 | signal |
| 6 | SEL1 | Drive select 1 | signal |
| 7 | /DACK | DMA acknowledge | signal |
| 8 | DRQ | DMA request | signal |
| 9 | /RD | Read strobe, active low | signal |
| 10 | /WR | Write strobe, active low | signal |
| 11 | INT | Interrupt request | signal |
| 12 | DB0 | Data bus bit 0 | data |
| 13 | DB1 | Data bus bit 1 | data |
| 14 | DB2 | Data bus bit 2 | data |
| 15 | DB3 | Data bus bit 3 | data |
| 16 | DB4 | Data bus bit 4 | data |
| 17 | DB5 | Data bus bit 5 | data |
| 18 | DB6 | Data bus bit 6 | data |
| 19 | DB7 | Data bus bit 7 | data |
| 20 | GND | Ground | ground |
| 21 | A0 | Register address bit 0 | data |
| 22 | A1 | Register address bit 1 | data |
| 23 | INSYNC | Input data synchronized | signal |
| 24 | /CS | Chip select, active low | signal |
| 25 | PLO/SS | Select data separator type | signal |
| 26 | WINDOW | Data window from separator | signal |
| 27 | /UNSEP | Raw data and clock pulses | data |
| 28 | FAULT | Drive fault indication | signal |
| 29 | WRDATA | Composite write data | data |
| 30 | /COUNT-IP1 | Seek count or optional input | signal |
| 31 | /TRK0 | Head at track zero | signal |
| 32 | /READY0 | Ready from drive 0 | signal |
| 33 | WRPROT | Write protect input | signal |
| 34 | /INDEX | Index pulse | signal |
| 35 | WREN | Write enable to drive | signal |
| 36 | SEEK/STEP | Seek or step pulse | signal |
| 37 | DIR | Step direction | signal |
| 38 | LOAD | Load read/write head | signal |
| 39 | LOWCUR | Select reduced write current | signal |
| 40 | VCC | Positive supply | power |

## Key data

- type — Programmable floppy disk controller
- interface — FDC · BBC Micro
