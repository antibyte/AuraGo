# Centronics · IEEE 1284-B

Parallel printer interface in compatibility mode. Contact 1 carries the strobe and 2–9 carry the byte, least significant bit first.

Drawing reference — Plug, mating face. The opposite face mirrors these positions. This map follows the Epson parallel B port. Earlier Centronics printers vary in the use of optional contacts. The compact C port differs.

## Evidence

Epson EPL-N2000 User’s Guide, Appendix A, Parallel B Interface, p. A-6

- <https://files.support.epson.com/pdf/epln2k/epln2ku1.pdf>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | /STROBE | Printer data strobe | signal |
| 2 | D0 | Data bit 0 | data |
| 3 | D1 | Data bit 1 | data |
| 4 | D2 | Data bit 2 | data |
| 5 | D3 | Data bit 3 | data |
| 6 | D4 | Data bit 4 | data |
| 7 | D5 | Data bit 5 | data |
| 8 | D6 | Data bit 6 | data |
| 9 | D7 | Data bit 7 | data |
| 10 | /ACK | Transfer acknowledge | signal |
| 11 | BUSY | Busy indication | signal |
| 12 | PE | Paper error | signal |
| 13 | SEL | Printer selected | signal |
| 14 | /AUTOFD | Automatic line feed | signal |
| 15 | NC | No connection | nc |
| 16 | GND | Ground | ground |
| 17 | CG | Chassis or cable shield | ground |
| 18 | PLH | Peripheral logic high reference | power |
| 19 | GND | Ground | ground |
| 20 | GND | Ground | ground |
| 21 | GND | Ground | ground |
| 22 | GND | Ground | ground |
| 23 | GND | Ground | ground |
| 24 | GND | Ground | ground |
| 25 | GND | Ground | ground |
| 26 | GND | Ground | ground |
| 27 | GND | Ground | ground |
| 28 | GND | Ground | ground |
| 29 | GND | Ground | ground |
| 30 | GND | Ground | ground |
| 31 | /INIT | Initialize printer | signal |
| 32 | /FAULT | Printer error | signal |
| 33 | GND | Ground | ground |
| 34 | NC | No connection | nc |
| 35 | +5V | +5 V supply | power |
| 36 | /SELECTIN | Select printer from host | signal |

## Key data

- type — Micro Ribbon · 2 × 18
- interface — IEEE 1284-B
