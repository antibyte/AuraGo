# Atari BLiTTER

The BLiTTER copies, masks and combines rectangular areas of memory. It requests the 68000 bus and drives its own addresses during a transfer.

Drawing reference — Top view. The opposite face mirrors these positions. The Atari drawings for U101 and U66 both place VCC at 1 and 33. Pin 35 is ground. Some transcribed pin lists confuse these connections.

## Evidence

Checked 2026-12-30. Atari STE Field Service Manual, U101. 1040STF schematic, U66. Mega ST service manual, parts list.

- <https://markfixesstuff.com/wp-content/uploads/2026/11/Atari-STe-Field-Service-Manual-C302481-001-1991.pdf#page=77>
- <https://markfixesstuff.com/wp-content/uploads/2026/11/Atari-1040STf-Schematic-1986.pdf#page=2>
- <https://markfixesstuff.com/wp-content/uploads/2026/11/Atari-Mega-ST-Service-Manual.pdf#page=63>
- <https://groups.google.com/g/comp.sys.atari.st/c/ImPmAo0FEuU>

The perimeter follows the pin numbers in the manufacturer’s top view. Count the contacts on each side before locating the first contact.

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | VCC | Positive supply | power |
| 2 | A21 | Address bit 21 | data |
| 3 | A22 | Address bit 22 | data |
| 4 | A23 | Address bit 23 | data |
| 5 | GND | Ground | ground |
| 6 | D15 | Data bit 15 | data |
| 7 | D14 | Data bit 14 | data |
| 8 | D13 | Data bit 13 | data |
| 9 | D12 | Data bit 12 | data |
| 10 | D11 | Data bit 11 | data |
| 11 | D10 | Data bit 10 | data |
| 12 | D9 | Data bit 9 | data |
| 13 | D8 | Data bit 8 | data |
| 14 | D7 | Data bit 7 | data |
| 15 | D6 | Data bit 6 | data |
| 16 | D5 | Data bit 5 | data |
| 17 | D4 | Data bit 4 | data |
| 18 | D3 | Data bit 3 | data |
| 19 | D2 | Data bit 2 | data |
| 20 | D1 | Data bit 1 | data |
| 21 | D0 | Data bit 0 | data |
| 22 | NC | No connection | nc |
| 23 | /AS | Address strobe | signal |
| 24 | /UDS | Strobe for upper data byte | signal |
| 25 | /LDS | Strobe for lower data byte | signal |
| 26 | R/W | Read high, write low | signal |
| 27 | /DTACK | Data transfer acknowledge | signal |
| 28 | /BGI | Bus grant input | signal |
| 29 | /BGACK | Bus grant acknowledge | signal |
| 30 | /BR | Bus request | signal |
| 31 | NC | No connection | nc |
| 32 | NC | No connection | nc |
| 33 | VCC | Positive supply | power |
| 34 | CLK | 8 MHz system clock | signal |
| 35 | GND | Ground | ground |
| 36 | NC | No connection | nc |
| 37 | /BGO | Bus grant output | signal |
| 38 | /RESET | Reset, active low | signal |
| 39 | /BERR | Bus error | signal |
| 40 | /BGKI | Bus grant acknowledge input | signal |
| 41 | /INT | Interrupt request, active low | signal |
| 42 | NC | No connection | nc |
| 43 | FC2 | Processor function code bit 2 | signal |
| 44 | FC1 | Processor function code bit 1 | signal |
| 45 | FC0 | Processor function code bit 0 | signal |
| 46 | NC | No connection | nc |
| 47 | A1 | Address bit 1 | data |
| 48 | A2 | Address bit 2 | data |
| 49 | A3 | Address bit 3 | data |
| 50 | A4 | Address bit 4 | data |
| 51 | A5 | Address bit 5 | data |
| 52 | A6 | Address bit 6 | data |
| 53 | A7 | Address bit 7 | data |
| 54 | A8 | Address bit 8 | data |
| 55 | A9 | Address bit 9 | data |
| 56 | A10 | Address bit 10 | data |
| 57 | A11 | Address bit 11 | data |
| 58 | A12 | Address bit 12 | data |
| 59 | A13 | Address bit 13 | data |
| 60 | NC | No connection | nc |
| 61 | A14 | Address bit 14 | data |
| 62 | A15 | Address bit 15 | data |
| 63 | A16 | Address bit 16 | data |
| 64 | A17 | Address bit 17 | data |
| 65 | A18 | Address bit 18 | data |
| 66 | A19 | Address bit 19 | data |
| 67 | A20 | Address bit 20 | data |
| 68 | NC | No connection | nc |

## Key data

- type — Bit block transfer processor
- interface — Atari ST / STE · 68000
