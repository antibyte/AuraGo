# Atari ST GLUE

GLUE decodes addresses for ROM and peripherals, generates display timing and controls bus handshakes and interrupts in the ST.

Drawing reference — Top view. The opposite face mirrors these positions. On the 1040STF diagram TEST is strapped to ground. The later GST MCU integrates the functions of both GLUE and the memory controller.

## Evidence

Checked 2026-12-30. Atari 1040STF schematic, U65. Atari ST Internals, fig. 1.2-1. SAMS Computerfacts 520ST, U12.

- <https://markfixesstuff.com/wp-content/uploads/2026/11/Atari-1040STf-Schematic-1986.pdf#page=2>
- <https://www.atarimania.com/documents/Atari-ST-Internals.pdf#page=21>
- <https://markfixesstuff.com/wp-content/uploads/2026/10/SAMS-Computerfacts-CSCS12-Atari-520ST.pdf#page=48>
- <https://www.atari-computermuseum.de/megast.htm>

The perimeter follows the pin numbers in the manufacturer’s top view. Count the contacts on each side before locating the first contact.

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | VCC | Positive supply | power |
| 2 | A14 | Address bit 14 | data |
| 3 | A15 | Address bit 15 | data |
| 4 | A16 | Address bit 16 | data |
| 5 | A17 | Address bit 17 | data |
| 6 | A18 | Address bit 18 | data |
| 7 | A19 | Address bit 19 | data |
| 8 | A20 | Address bit 20 | data |
| 9 | A21 | Address bit 21 | data |
| 10 | A22 | Address bit 22 | data |
| 11 | A23 | Address bit 23 | data |
| 12 | /AS | Address strobe | signal |
| 13 | FC2 | Processor function code bit 2 | signal |
| 14 | FC1 | Processor function code bit 1 | signal |
| 15 | FC0 | Processor function code bit 0 | signal |
| 16 | /VMA | Valid memory address for synchronous peripheral | signal |
| 17 | /ROM4 | ROM region 4 select | signal |
| 18 | /ROM3 | ROM region 3 select | signal |
| 19 | /ROM2 | ROM region 2 select | signal |
| 20 | /ROM1 | ROM region 1 select | signal |
| 21 | /ROM0 | ROM region 0 select | signal |
| 22 | /RESET | Reset, active low | signal |
| 23 | /RAM | RAM cycle select | signal |
| 24 | /DMA | DMA cycle signal | signal |
| 25 | /DEV | Peripheral region select | signal |
| 26 | /FCS | Select DMA registers | signal |
| 27 | /BGI | Bus grant input | signal |
| 28 | RDY | Ready for data transfer | signal |
| 29 | /VPA | Valid peripheral address | signal |
| 30 | /BERR | Bus error | signal |
| 31 | /DTACK | Data transfer acknowledge | signal |
| 32 | /IPL1 | Interrupt priority bit 1 | signal |
| 33 | /IPL2 | Interrupt priority bit 2 | signal |
| 34 | CLK | 8 MHz system clock | signal |
| 35 | GND | Ground | ground |
| 36 | /BLANK | Display blanking signal | signal |
| 37 | HSYNC | Horizontal sync | signal |
| 38 | VSYNC | Vertical sync | signal |
| 39 | DE | Display enable | signal |
| 40 | /BR | Bus request | signal |
| 41 | /BGACK | Bus grant acknowledge | signal |
| 42 | /6850CS | Select 6850 ACIA | signal |
| 43 | 500k | 500 kHz clock output | signal |
| 44 | /MFPINT | Interrupt from 68901 MFP | signal |
| 45 | /BGO | Bus grant output | signal |
| 46 | /LDS | Strobe for lower data byte | signal |
| 47 | /UDS | Strobe for upper data byte | signal |
| 48 | D0 | Data bit 0 | data |
| 49 | D1 | Data bit 1 | data |
| 50 | /IACK | Interrupt acknowledge | signal |
| 51 | /MFPCS | Select 68901 MFP | signal |
| 52 | TEST | Test input tied to ground on STf | signal |
| 53 | /SNDCS | Select sound generator | signal |
| 54 | 2M | 2 MHz clock output | signal |
| 55 | R/W | Read high, write low | signal |
| 56 | A1 | Address bit 1 | data |
| 57 | A2 | Address bit 2 | data |
| 58 | A3 | Address bit 3 | data |
| 59 | A4 | Address bit 4 | data |
| 60 | A5 | Address bit 5 | data |
| 61 | A6 | Address bit 6 | data |
| 62 | A7 | Address bit 7 | data |
| 63 | A8 | Address bit 8 | data |
| 64 | A9 | Address bit 9 | data |
| 65 | A10 | Address bit 10 | data |
| 66 | A11 | Address bit 11 | data |
| 67 | A12 | Address bit 12 | data |
| 68 | A13 | Address bit 13 | data |

## Key data

- type — System logic and address decoder
- interface — Atari ST · 68000
