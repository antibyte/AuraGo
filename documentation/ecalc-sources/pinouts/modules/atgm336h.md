# ZhongKe ATGM336H-5N

Compact satellite navigation receiver. The antenna signal enters at 11 between two ground pads.

Component side, oriented as described. VCC_RF is an output. Leave the reserved pads and the unused two-wire bus pads open as specified for the 5N.

## Evidence

ZhongKe Microelectronics ATGM336H-5N User Manual, sections 2.3 and 2.4

- <https://w2.electrodragon.com/Chip-cn-dat/ZHONGKEWEI-dat/ATGM336H-dat/ZHONGKEWEI-ATGM336H-5N31.pdf>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | GND | Ground | ground |
| 2 | TXD | UART transmit data | data |
| 3 | RXD | UART receive data | data |
| 4 | 1PPS | Precision time pulse | signal |
| 5 | ON/OFF | Pull low for shutdown | signal |
| 6 | VBAT | Battery supply | power |
| 7 | NC | No connection | nc |
| 8 | VCC | Positive supply | power |
| 9 | nRESET | Reset, active low | signal |
| 10 | GND | Ground | ground |
| 11 | RF_IN | Radio frequency input | signal |
| 12 | GND | Ground | ground |
| 13 | NC | No connection | nc |
| 14 | VCC_RF | RF section supply output | power |
| 15 | RSVD | Reserved | nc |
| 16 | SDA | I²C serial data | data |
| 17 | SCL | I²C serial clock | signal |
| 18 | RSVD | Reserved | nc |

## Key data

- type — LCC-18
- interface — GNSS · NMEA 0183
