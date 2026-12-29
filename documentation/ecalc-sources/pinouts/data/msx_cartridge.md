# MSX · Cartridge Slot

Standard MSX cartridge slot for ROMs, memory mappers, sound cartridges and interfaces.

Drawing reference — Slot, mating face. The opposite face mirrors these positions. The end with CS1 and CS2 is on the left in the socket view. The reserved contacts must remain open.

## Evidence

Philips VG8235 manual, MSX cartridge connector table via MSX FAQ

- <https://www.faq.msxnet.org/connector.html>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | /CS1 | ROM select $4000–$7FFF | signal |
| 2 | /CS2 | ROM select $8000–$BFFF | signal |
| 3 | /CS12 | ROM select $4000–$BFFF | signal |
| 4 | /SLTSL | Cartridge slot select | signal |
| 5 | RSVD | Reserved | nc |
| 6 | /RFSH | Memory refresh | signal |
| 7 | /WAIT | Extend the bus cycle | signal |
| 8 | /INT | Interrupt request, active low | signal |
| 9 | /M1 | First machine cycle | signal |
| 10 | /BUSDIR | External data buffer direction | signal |
| 11 | /IORQ | I/O request | signal |
| 12 | /MREQ | Memory request | signal |
| 13 | /WR | Write strobe, active low | signal |
| 14 | /RD | Read strobe, active low | signal |
| 15 | /RESET | Reset, active low | signal |
| 16 | RSVD | Reserved | nc |
| 17 | A9 | Address bit 9 | data |
| 18 | A15 | Address bit 15 | data |
| 19 | A11 | Address bit 11 | data |
| 20 | A10 | Address bit 10 | data |
| 21 | A7 | Address bit 7 | data |
| 22 | A6 | Address bit 6 | data |
| 23 | A12 | Address bit 12 | data |
| 24 | A8 | Address bit 8 | data |
| 25 | A14 | Address bit 14 | data |
| 26 | A13 | Address bit 13 | data |
| 27 | A1 | Address bit 1 | data |
| 28 | A0 | Address bit 0 | data |
| 29 | A3 | Address bit 3 | data |
| 30 | A2 | Address bit 2 | data |
| 31 | A5 | Address bit 5 | data |
| 32 | A4 | Address bit 4 | data |
| 33 | D1 | Data bit 1 | data |
| 34 | D0 | Data bit 0 | data |
| 35 | D3 | Data bit 3 | data |
| 36 | D2 | Data bit 2 | data |
| 37 | D5 | Data bit 5 | data |
| 38 | D4 | Data bit 4 | data |
| 39 | D7 | Data bit 7 | data |
| 40 | D6 | Data bit 6 | data |
| 41 | GND | Ground | ground |
| 42 | CLOCK | System clock | signal |
| 43 | GND | Ground | ground |
| 44 | SW1 | Cartridge insertion interlock | signal |
| 45 | +5V | +5 V supply | power |
| 46 | SW2 | Cartridge insertion interlock | signal |
| 47 | +5V | +5 V supply | power |
| 48 | +12V | +12 V supply | power |
| 49 | SOUNDIN | External audio input | signal |
| 50 | -12V | −12 V supply | power |

## Key data

- type — 2 × 25 · 2.54 mm
- interface — Z80 / SLTSL
