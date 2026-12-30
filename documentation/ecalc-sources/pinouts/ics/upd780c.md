# NEC µPD780C / Sharp LH0080A

NEC and Sharp supplied Z80-compatible processors for Japanese computers and controllers. Their 40-pin versions share the familiar memory, I/O and refresh control signals.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. The NEC 780C, 780C-1 and 780C-2 are rated for 2.5, 4 and 6 MHz. Sharp also offered 44-pin versions. Pin 1 and the clock are in different positions on QFP and QFJ packages.

## Evidence

Checked 2026-12-30. NEC µPD780 data sheet, package and pin configuration. Sharp LH0080 Z80 CPU, pin connections and ordering information, pp. 1–2.

- <https://alamogameshop.com/images/datasheets/PD780.PDF#page=1>
- <https://alamogameshop.com/images/datasheets/PD780.PDF#page=2>
- <https://suzushoweb.com/pdf_file/533506202c31a.pdf#page=1>
- <https://suzushoweb.com/pdf_file/533506202c31a.pdf#page=2>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | A11 | Address bit 11 | data |
| 2 | A12 | Address bit 12 | data |
| 3 | A13 | Address bit 13 | data |
| 4 | A14 | Address bit 14 | data |
| 5 | A15 | Address bit 15 | data |
| 6 | CLK | System clock | signal |
| 7 | D4 | Data bit 4 | data |
| 8 | D3 | Data bit 3 | data |
| 9 | D5 | Data bit 5 | data |
| 10 | D6 | Data bit 6 | data |
| 11 | VCC | Positive supply | power |
| 12 | D2 | Data bit 2 | data |
| 13 | D7 | Data bit 7 | data |
| 14 | D0 | Data bit 0 | data |
| 15 | D1 | Data bit 1 | data |
| 16 | /INT | Interrupt request, active low | signal |
| 17 | /NMI | Non-maskable interrupt | signal |
| 18 | /HALT | Processor halted | signal |
| 19 | /MREQ | Memory request | signal |
| 20 | /IORQ | I/O request | signal |
| 21 | /RD | Read strobe, active low | signal |
| 22 | /WR | Write strobe, active low | signal |
| 23 | /BUSAK | Bus request acknowledged | signal |
| 24 | /WAIT | Extend the bus cycle | signal |
| 25 | /BUSRQ | External bus request | signal |
| 26 | /RESET | Reset, active low | signal |
| 27 | /M1 | First machine cycle | signal |
| 28 | /RFSH | Dynamic memory refresh | signal |
| 29 | GND | Ground | ground |
| 30 | A0 | Address bit 0 | data |
| 31 | A1 | Address bit 1 | data |
| 32 | A2 | Address bit 2 | data |
| 33 | A3 | Address bit 3 | data |
| 34 | A4 | Address bit 4 | data |
| 35 | A5 | Address bit 5 | data |
| 36 | A6 | Address bit 6 | data |
| 37 | A7 | Address bit 7 | data |
| 38 | A8 | Address bit 8 | data |
| 39 | A9 | Address bit 9 | data |
| 40 | A10 | Address bit 10 | data |

## Key data

- type — Z80-compatible microprocessor
- interface — MSX · CP/M · Z80
