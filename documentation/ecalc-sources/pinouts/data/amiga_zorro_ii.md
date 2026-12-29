# Amiga · Zorro II

Logical Zorro II bus signals in an Amiga expansion slot, with odd and even pins on opposite faces.

Drawing reference — Slot, mating face. The opposite face mirrors these positions. Pin 1 starts the ground end. The bracketed legacy signals in the hardware manual vary by host. Check the computer before using them.

## Evidence

Amiga Hardware Reference Manual, Appendix K, Physical and Logical Signal Names, Zorro II column

- <https://www.theflatnet.de/pub/cbm/amiga/AmigaDevDocs/hard_k.html>
- <https://old.pinouts.ru/Slots/ZorroII_pinout.shtml>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | GND | Ground | ground |
| 2 | GND | Ground | ground |
| 3 | GND | Ground | ground |
| 4 | GND | Ground | ground |
| 5 | +5V | +5 V supply | power |
| 6 | +5V | +5 V supply | power |
| 7 | /OWN | Bus owned by external master | signal |
| 8 | -5V | −5 V bias supply | power |
| 9 | /SLAVE | Selected expansion card indication | signal |
| 10 | +12V | +12 V supply | power |
| 11 | /CFGOUT | Autoconfig chain | signal |
| 12 | /CFGIN | Autoconfig chain | signal |
| 13 | GND | Ground | ground |
| 14 | /C3 | System clock phase | signal |
| 15 | CDAC | System clock phase | signal |
| 16 | /C1 | System clock phase | signal |
| 17 | /OVR | Override on-board address decoding | signal |
| 18 | XRDY | Expansion ready | signal |
| 19 | /INT2 | Interrupt request 2 | signal |
| 20 | -12V | −12 V supply | power |
| 21 | A5 | Address bit 5 | data |
| 22 | /INT6 | Interrupt request 6 | signal |
| 23 | A6 | Address bit 6 | data |
| 24 | A4 | Address bit 4 | data |
| 25 | GND | Ground | ground |
| 26 | A3 | Address bit 3 | data |
| 27 | A2 | Address bit 2 | data |
| 28 | A7 | Address bit 7 | data |
| 29 | A1 | Address bit 1 | data |
| 30 | A8 | Address bit 8 | data |
| 31 | FC0 | Function code bit 0 | signal |
| 32 | A9 | Address bit 9 | data |
| 33 | FC1 | Function code bit 1 | signal |
| 34 | A10 | Address bit 10 | data |
| 35 | FC2 | Function code bit 2 | signal |
| 36 | A11 | Address bit 11 | data |
| 37 | GND | Ground | ground |
| 38 | A12 | Address bit 12 | data |
| 39 | A13 | Address bit 13 | data |
| 40 | /EINT7 | Interrupt request 7 | signal |
| 41 | A14 | Address bit 14 | data |
| 42 | /EINT5 | Interrupt request 5 | signal |
| 43 | A15 | Address bit 15 | data |
| 44 | /EINT4 | Interrupt request 4 | signal |
| 45 | A16 | Address bit 16 | data |
| 46 | /BERR | Bus error | signal |
| 47 | A17 | Address bit 17 | data |
| 48 | /VPA | Valid peripheral address | signal |
| 49 | GND | Ground | ground |
| 50 | E | Peripheral enable clock | signal |
| 51 | /VMA | Valid memory address for synchronous peripheral | signal |
| 52 | A18 | Address bit 18 | data |
| 53 | /RST | Reset, active low | signal |
| 54 | A19 | Address bit 19 | data |
| 55 | /HLT | Processor halt, active low | signal |
| 56 | A20 | Address bit 20 | data |
| 57 | A22 | Address bit 22 | data |
| 58 | A21 | Address bit 21 | data |
| 59 | A23 | Address bit 23 | data |
| 60 | /BR | Bus request | signal |
| 61 | GND | Ground | ground |
| 62 | /BGACK | Bus grant acknowledge | signal |
| 63 | D15 | Data bit 15 | data |
| 64 | /BG | Bus grant | signal |
| 65 | D14 | Data bit 14 | data |
| 66 | /DTACK | Data transfer acknowledge | signal |
| 67 | D13 | Data bit 13 | data |
| 68 | READ | Read high, write low | signal |
| 69 | D12 | Data bit 12 | data |
| 70 | /LDS | Strobe for lower data byte | signal |
| 71 | D11 | Data bit 11 | data |
| 72 | /UDS | Strobe for upper data byte | signal |
| 73 | GND | Ground | ground |
| 74 | /AS | Address strobe | signal |
| 75 | D0 | Data bit 0 | data |
| 76 | D10 | Data bit 10 | data |
| 77 | D1 | Data bit 1 | data |
| 78 | D9 | Data bit 9 | data |
| 79 | D2 | Data bit 2 | data |
| 80 | D8 | Data bit 8 | data |
| 81 | D3 | Data bit 3 | data |
| 82 | D7 | Data bit 7 | data |
| 83 | D4 | Data bit 4 | data |
| 84 | D6 | Data bit 6 | data |
| 85 | GND | Ground | ground |
| 86 | D5 | Data bit 5 | data |
| 87 | GND | Ground | ground |
| 88 | GND | Ground | ground |
| 89 | GND | Ground | ground |
| 90 | GND | Ground | ground |
| 91 | GND | Ground | ground |
| 92 | E7M | External 7 MHz clock | signal |
| 93 | DOE | Enable data buffers | signal |
| 94 | /BUSRST | Expansion bus reset | signal |
| 95 | /GBG | Global bus grant | signal |
| 96 | /EINT1 | Interrupt request 1 | signal |
| 97 | NC | No connection | nc |
| 98 | NC | No connection | nc |
| 99 | GND | Ground | ground |
| 100 | GND | Ground | ground |

## Key data

- type — 2 × 50 · 2.54 mm
- interface — 16 bit · Autoconfig
