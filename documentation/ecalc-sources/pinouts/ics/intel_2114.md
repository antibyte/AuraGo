# Intel 2114 / 2114A

The 2114 stores a nibble at each of 1,024 addresses. Two chips supply an 8-bit data path, while a single chip can store a four-bit colour index.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. Pins 11–14 are bidirectional. I/O1 is pin 14. /CS and /WE are active low. Read the address numbers around the supply pins carefully.

## Evidence

Checked 2026-12-30. Intel Component Data Catalog 1978, 2114 and Intel 2114A data sheet, pin configuration. Collector’s Guide to Vintage Intel Microchips, 2114 package variants.

- <https://bitsavers.trailing-edge.com/components/intel/_dataBooks/1978_Intel_Component_Data_Catalog.pdf#page=126>
- <https://www.cpu-galaxy.at/CPU/Ram%20Rom%20Eprom/Other_Intel_chips/other_intel-Dateien/2114A_Datasheet.pdf#page=1>
- <https://www.cpushack.com/wp-content/uploads/2018/06/VintageIntelMicrochipsRev4.pdf#page=271>
- <https://www.cpushack.com/wp-content/uploads/2018/06/VintageIntelMicrochipsRev4.pdf#page=270>
- <https://www.cpushack.com/wp-content/uploads/2018/06/VintageIntelMicrochipsRev4.pdf#page=279>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | A6 | Address bit 6 | data |
| 2 | A5 | Address bit 5 | data |
| 3 | A4 | Address bit 4 | data |
| 4 | A3 | Address bit 3 | data |
| 5 | A0 | Address bit 0 | data |
| 6 | A1 | Address bit 1 | data |
| 7 | A2 | Address bit 2 | data |
| 8 | /CS | Chip select, active low | signal |
| 9 | GND | Ground | ground |
| 10 | /WE | Write enable, active low | signal |
| 11 | I/O4 | Bidirectional memory data line 4 | data |
| 12 | I/O3 | Bidirectional memory data line 3 | data |
| 13 | I/O2 | Bidirectional memory data line 2 | data |
| 14 | I/O1 | Bidirectional memory data line 1 | data |
| 15 | A9 | Address bit 9 | data |
| 16 | A8 | Address bit 8 | data |
| 17 | A7 | Address bit 7 | data |
| 18 | VCC | Positive supply | power |

## Key data

- type — 1K × 4 static RAM
- interface — SRAM · 5 V
