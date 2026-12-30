# Intel 2102 / 2102A

Each 2102 holds one bit at 1,024 addresses. Eight devices with common address and select lines form a 1 KB bank.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. Data input and output are separate. A0 is pin 8, ground is pin 9 and +5 V is pin 10. The memory needs no refresh.

## Evidence

Checked 2026-12-30. Intel Data Catalog 1976 and Component Data Catalog 1978, 2102A pin configuration. Collector’s Guide to Vintage Intel Microchips, 2102 packages.

- <https://bitsavers.trailing-edge.com/components/intel/_dataBooks/1976_Intel_Data_Catalog.pdf#page=48>
- <https://bitsavers.trailing-edge.com/components/intel/_dataBooks/1978_Intel_Component_Data_Catalog.pdf#page=62>
- <https://www.cpushack.com/wp-content/uploads/2018/06/VintageIntelMicrochipsRev4.pdf#page=204>
- <https://www.cpushack.com/wp-content/uploads/2018/06/VintageIntelMicrochipsRev4.pdf#page=203>
- <https://www.cpushack.com/wp-content/uploads/2018/06/VintageIntelMicrochipsRev4.pdf#page=207>
- <https://www.cpushack.com/wp-content/uploads/2018/06/VintageIntelMicrochipsRev4.pdf#page=209>
- <https://www.cpushack.com/wp-content/uploads/2018/06/VintageIntelMicrochipsRev4.pdf#page=210>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | A6 | Address bit 6 | data |
| 2 | A5 | Address bit 5 | data |
| 3 | R/W | Read high, write low | signal |
| 4 | A1 | Address bit 1 | data |
| 5 | A2 | Address bit 2 | data |
| 6 | A3 | Address bit 3 | data |
| 7 | A4 | Address bit 4 | data |
| 8 | A0 | Address bit 0 | data |
| 9 | GND | Ground | ground |
| 10 | VCC | Positive supply | power |
| 11 | DIN | Write data input | data |
| 12 | DOUT | Three-state read data output | data |
| 13 | /CE | Chip enable, active low | signal |
| 14 | A9 | Address bit 9 | data |
| 15 | A8 | Address bit 8 | data |
| 16 | A7 | Address bit 7 | data |

## Key data

- type — 1K × 1 static RAM
- interface — SRAM · 5 V
