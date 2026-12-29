# Amiga 500 · Trapdoor CNX

Bottom expansion header for RAM and the real-time clock. Pin 1 is the end of the odd row adjacent to the +5 V pair.

Drawing reference — Plug, mating face. The opposite face mirrors these positions. The 86-way side expansion is a different bus. Check JP3 before assigning the RAS lines.

## Evidence

Commodore A500 rev. 6A schematic, CNX · Amiga 500 memory expansion contact list

- <https://amigawiki.org/dnl/schematics/A500_R6.pdf>
- <https://old.pinouts.ru/Motherboard/amiga_500_trapdoor_pinout.shtml>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | +5V | +5 V supply | power |
| 2 | +5V | +5 V supply | power |
| 3 | GND | Ground | ground |
| 4 | GND | Ground | ground |
| 5 | XDRD0 | RAM expansion data bit 0 | data |
| 6 | XDRD1 | RAM expansion data bit 1 | data |
| 7 | XDRD2 | RAM expansion data bit 2 | data |
| 8 | XDRD3 | RAM expansion data bit 3 | data |
| 9 | XDRD4 | RAM expansion data bit 4 | data |
| 10 | XDRD5 | RAM expansion data bit 5 | data |
| 11 | XDRD6 | RAM expansion data bit 6 | data |
| 12 | XDRD7 | RAM expansion data bit 7 | data |
| 13 | XDRD8 | RAM expansion data bit 8 | data |
| 14 | XDRD9 | RAM expansion data bit 9 | data |
| 15 | XDRD10 | RAM expansion data bit 10 | data |
| 16 | XDRD11 | RAM expansion data bit 11 | data |
| 17 | XDRD12 | RAM expansion data bit 12 | data |
| 18 | XDRD13 | RAM expansion data bit 13 | data |
| 19 | XDRD14 | RAM expansion data bit 14 | data |
| 20 | XDRD15 | RAM expansion data bit 15 | data |
| 21 | GND | Ground | ground |
| 22 | GND | Ground | ground |
| 23 | A8 | Address bit 8 | data |
| 24 | A7 | Address bit 7 | data |
| 25 | A6 | Address bit 6 | data |
| 26 | A5 | Address bit 5 | data |
| 27 | A4 | Address bit 4 | data |
| 28 | A3 | Address bit 3 | data |
| 29 | A2 | Address bit 2 | data |
| 30 | A1 | Address bit 1 | data |
| 31 | A0 | Address bit 0 | data |
| 32 | /EXRAM | Expansion memory present | signal |
| 33 | GND | Ground | ground |
| 34 | GND | Ground | ground |
| 35 | /CASL | Column strobe for the respective byte | signal |
| 36 | /CASH | Column strobe for the respective byte | signal |
| 37 | /RAS0 | DRAM bank row strobe | signal |
| 38 | /RAS1 | DRAM bank row strobe | signal |
| 39 | /WE | Write strobe, active low | signal |
| 40 | /CCK | Inverted colour clock | signal |
| 41 | XD0 | RTC data bit 0 | data |
| 42 | XD1 | RTC data bit 1 | data |
| 43 | XD2 | RTC data bit 2 | data |
| 44 | XD3 | RTC data bit 3 | data |
| 45 | XA0 | RTC register address bit 0 | data |
| 46 | XA1 | RTC register address bit 1 | data |
| 47 | XA2 | RTC register address bit 2 | data |
| 48 | XA3 | RTC register address bit 3 | data |
| 49 | /XCLKRD | Real-time clock read strobe | signal |
| 50 | /XCLKWR | Real-time clock write strobe | signal |
| 51 | +5V | +5 V supply | power |
| 52 | +5V | +5 V supply | power |
| 53 | GND | Ground | ground |
| 54 | GND | Ground | ground |
| 55 | +12V | +12 V supply | power |
| 56 | -12V | −12 V supply | power |

## Key data

- type — 2 × 28 · CNX
- interface — RAM / RTC
