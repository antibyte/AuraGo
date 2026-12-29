# Commodore 64 · Expansion Port

Rear cartridge slot with the address, data and control buses of the 6510.

Drawing reference — Slot, mating face. The opposite face mirrors these positions. Looking into the computer, pin 1 is at the upper right. The lower row skips I, O and Q. Insert cards with power off.

## Evidence

Commodore 64 Programmer’s Reference Guide, I/O guide · Commodore port diagrams, p. 4

- <https://www.commodore.ca/wp-content/uploads/2018/11/c64-programmers_reference_guide-06-input_output_guide.pdf>
- <https://www.commodore.ca/wp-content/uploads/2018/11/commodore_pet_vic-20_c64_port_pinouts.pdf>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | GND | Ground | ground |
| 2 | +5V | +5 V supply | power |
| 3 | +5V | +5 V supply | power |
| 4 | /IRQ | Interrupt request, active low | signal |
| 5 | R/W | Read high, write low | signal |
| 6 | DOTCLK | Pixel clock | signal |
| 7 | /IO1 | Cartridge I/O select $DE00–$DEFF | signal |
| 8 | /GAME | Cartridge memory configuration | signal |
| 9 | /EXROM | Cartridge memory configuration | signal |
| 10 | /IO2 | Cartridge I/O select $DF00–$DFFF | signal |
| 11 | /ROML | Lower cartridge ROM select | signal |
| 12 | BA | Bus available | signal |
| 13 | /DMA | Request control of the bus | signal |
| 14 | D7 | Data bit 7 | data |
| 15 | D6 | Data bit 6 | data |
| 16 | D5 | Data bit 5 | data |
| 17 | D4 | Data bit 4 | data |
| 18 | D3 | Data bit 3 | data |
| 19 | D2 | Data bit 2 | data |
| 20 | D1 | Data bit 1 | data |
| 21 | D0 | Data bit 0 | data |
| 22 | GND | Ground | ground |
| A | GND | Ground | ground |
| B | /ROMH | Upper cartridge ROM select | signal |
| C | /RESET | Reset, active low | signal |
| D | /NMI | Non-maskable interrupt | signal |
| E | φ2 | Clock phase | signal |
| F | A15 | Address bit 15 | data |
| H | A14 | Address bit 14 | data |
| J | A13 | Address bit 13 | data |
| K | A12 | Address bit 12 | data |
| L | A11 | Address bit 11 | data |
| M | A10 | Address bit 10 | data |
| N | A9 | Address bit 9 | data |
| P | A8 | Address bit 8 | data |
| R | A7 | Address bit 7 | data |
| S | A6 | Address bit 6 | data |
| T | A5 | Address bit 5 | data |
| U | A4 | Address bit 4 | data |
| V | A3 | Address bit 3 | data |
| W | A2 | Address bit 2 | data |
| X | A1 | Address bit 1 | data |
| Y | A0 | Address bit 0 | data |
| Z | GND | Ground | ground |

## Key data

- type — 2 × 22 · 2.54 mm
- interface — 6510 · ROML / ROMH
