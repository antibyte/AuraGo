# Acorn ARM2 VL86C010

The ARM2 provides the Archimedes with a 32-bit data bus and a 26-bit address space. SEQ helps the memory controller prepare for the next address. The coprocessor has a separate handshake.

Drawing reference — Top view. The opposite face mirrors these positions. Pin 1 sits in the middle of the marked edge. Both clock phases are inputs. RES resets the processor at high level and the R/W signal is low for a read.

## Evidence

Checked 2026-12-30. VLSI Technology, Acorn RISC Machine Family Data Manual, VL86C010, pp. 2-3 to 2-6.

- <https://www.bitsavers.org/components/vti/1990_Acorn_RISC_Machine_Family_Data_Manual.pdf#page=27>
- <https://www.bitsavers.org/components/vti/1990_Acorn_RISC_Machine_Family_Data_Manual.pdf#page=29>
- <https://www.bitsavers.org/components/vti/1990_Acorn_RISC_Machine_Family_Data_Manual.pdf#page=30>

The perimeter follows the pin numbers in the manufacturer’s top view. Count the contacts on each side before locating the first contact.

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | Φ2 | Non-overlapping input clock, phase 2 | signal |
| 2 | Φ1 | Non-overlapping input clock, phase 1 | signal |
| 3 | /R-W | Low for read, high for write | signal |
| 4 | /OPC | Instruction fetch, active low | signal |
| 5 | /MREQ | Memory request for the next cycle | signal |
| 6 | ABRT | Abort memory access | signal |
| 7 | /IRQ | Interrupt request, active low | signal |
| 8 | /FIRQ | Fast interrupt request | signal |
| 9 | RES | Reset, active high | signal |
| 10 | /TRAN | Request address translation | signal |
| 11 | VCC | Positive supply | power |
| 12 | CPB | Coprocessor busy | signal |
| 13 | /M1 | Inverted mode bit 1 | signal |
| 14 | /M0 | Inverted mode bit 0 | signal |
| 15 | SEQ | Next address is sequential | signal |
| 16 | ALE | Address latch control | signal |
| 17 | A25 | Address bit 25 | data |
| 18 | A24 | Address bit 24 | data |
| 19 | A23 | Address bit 23 | data |
| 20 | A22 | Address bit 22 | data |
| 21 | A21 | Address bit 21 | data |
| 22 | A20 | Address bit 20 | data |
| 23 | A19 | Address bit 19 | data |
| 24 | A18 | Address bit 18 | data |
| 25 | A17 | Address bit 17 | data |
| 26 | A16 | Address bit 16 | data |
| 27 | A15 | Address bit 15 | data |
| 28 | A14 | Address bit 14 | data |
| 29 | A13 | Address bit 13 | data |
| 30 | A12 | Address bit 12 | data |
| 31 | A11 | Address bit 11 | data |
| 32 | VCC | Positive supply | power |
| 33 | GND | Ground | ground |
| 34 | A10 | Address bit 10 | data |
| 35 | A9 | Address bit 9 | data |
| 36 | A8 | Address bit 8 | data |
| 37 | A7 | Address bit 7 | data |
| 38 | A6 | Address bit 6 | data |
| 39 | A5 | Address bit 5 | data |
| 40 | A4 | Address bit 4 | data |
| 41 | A3 | Address bit 3 | data |
| 42 | A2 | Address bit 2 | data |
| 43 | A1 | Address bit 1 | data |
| 44 | A0 | Address bit 0 | data |
| 45 | ABE | Address bus enable | signal |
| 46 | D0 | Data bit 0 | data |
| 47 | D1 | Data bit 1 | data |
| 48 | D2 | Data bit 2 | data |
| 49 | D3 | Data bit 3 | data |
| 50 | D4 | Data bit 4 | data |
| 51 | D5 | Data bit 5 | data |
| 52 | D6 | Data bit 6 | data |
| 53 | D7 | Data bit 7 | data |
| 54 | GND | Ground | ground |
| 55 | VCC | Positive supply | power |
| 56 | D8 | Data bit 8 | data |
| 57 | D9 | Data bit 9 | data |
| 58 | D10 | Data bit 10 | data |
| 59 | D11 | Data bit 11 | data |
| 60 | D12 | Data bit 12 | data |
| 61 | D13 | Data bit 13 | data |
| 62 | D14 | Data bit 14 | data |
| 63 | D15 | Data bit 15 | data |
| 64 | D16 | Data bit 16 | data |
| 65 | D17 | Data bit 17 | data |
| 66 | D18 | Data bit 18 | data |
| 67 | D19 | Data bit 19 | data |
| 68 | D20 | Data bit 20 | data |
| 69 | D21 | Data bit 21 | data |
| 70 | D22 | Data bit 22 | data |
| 71 | D23 | Data bit 23 | data |
| 72 | D24 | Data bit 24 | data |
| 73 | D25 | Data bit 25 | data |
| 74 | D26 | Data bit 26 | data |
| 75 | GND | Ground | ground |
| 76 | CPA | Coprocessor absent | signal |
| 77 | D27 | Data bit 27 | data |
| 78 | D28 | Data bit 28 | data |
| 79 | D29 | Data bit 29 | data |
| 80 | D30 | Data bit 30 | data |
| 81 | D31 | Data bit 31 | data |
| 82 | /CPI | Coprocessor instruction | signal |
| 83 | DBE | Data bus enable | signal |
| 84 | /B-W | Byte or word transfer | signal |

## Key data

- type — 32-bit RISC processor
- interface — Acorn Archimedes · MEMC
