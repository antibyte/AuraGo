# Amiga Alice 8374

Alice is the AGA DMA controller in the Amiga 1200 and 4000. It generates Chip RAM addresses and coordinates the Copper, Blitter and video fetches for Lisa.

Drawing reference — Top view. The opposite face mirrors these positions. The equal contact count can be misleading. Alice has a separate VBB node, two positive supply contacts and a different RAM interface from Agnus.

## Evidence

Checked 2026-12-30. Commodore A1200 schematic, U2 Alice and power sheet. Amiga Wiki, Agnus pinouts.

- <https://www.amigawiki.org/dnl/schematics/A1200_R1.pdf#page=3>
- <https://www.amigawiki.org/dnl/schematics/A1200_R1.pdf#page=7>
- <https://www.amigawiki.de/doku.php?id=de%3Aparts%3Aagnus_pinout>
- <https://www.amigawiki.de/doku.php?id=de%3Aparts%3Aalice>

The perimeter follows the pin numbers in the manufacturer’s top view. Count the contacts on each side before locating the first contact.

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | DRD13 | Chip RAM data bit 13 | data |
| 2 | DRD12 | Chip RAM data bit 12 | data |
| 3 | DRD11 | Chip RAM data bit 11 | data |
| 4 | DRD10 | Chip RAM data bit 10 | data |
| 5 | DRD9 | Chip RAM data bit 9 | data |
| 6 | DRD8 | Chip RAM data bit 8 | data |
| 7 | DRD7 | Chip RAM data bit 7 | data |
| 8 | DRD6 | Chip RAM data bit 6 | data |
| 9 | DRD5 | Chip RAM data bit 5 | data |
| 10 | DRD4 | Chip RAM data bit 4 | data |
| 11 | DRD3 | Chip RAM data bit 3 | data |
| 12 | DRD2 | Chip RAM data bit 2 | data |
| 13 | DRD1 | Chip RAM data bit 1 | data |
| 14 | DRD0 | Chip RAM data bit 0 | data |
| 15 | VCC | Positive supply | power |
| 16 | /RST | Reset, active low | signal |
| 17 | /INTR | Interrupt request, active low | signal |
| 18 | DMAL | DMA requests from Paula | signal |
| 19 | /BLS | Blitter slowdown request | signal |
| 20 | /DBR | Blitter bus request | signal |
| 21 | /WE | Write strobe, active low | signal |
| 22 | R/W | Read high, write low | signal |
| 23 | /REGEN | Enable custom register cycle | signal |
| 24 | NC | No connection | nc |
| 25 | /RAMEN | Enable access to Chip RAM | signal |
| 26 | RGA8 | Custom register address bit 8 | data |
| 27 | RGA7 | Custom register address bit 7 | data |
| 28 | RGA6 | Custom register address bit 6 | data |
| 29 | RGA5 | Custom register address bit 5 | data |
| 30 | RGA4 | Custom register address bit 4 | data |
| 31 | RGA3 | Custom register address bit 3 | data |
| 32 | RGA2 | Custom register address bit 2 | data |
| 33 | RGA1 | Custom register address bit 1 | data |
| 34 | SCLK | Master clock, about 28 MHz | signal |
| 35 | A20 | Address bit 20 | data |
| 36 | 14M | Clock at about 14 MHz | signal |
| 37 | /CDAC | Phase-shifted system clock | signal |
| 38 | 7M | System clock, about 7 MHz | signal |
| 39 | CCKQ | Quadrature colour clock | signal |
| 40 | CCK | Colour clock | signal |
| 41 | /NTSC | PAL or NTSC timing selection | signal |
| 42 | VSS | Ground | ground |
| 43 | DRA0 | DRAM address bit 0 | data |
| 44 | DRA1 | DRAM address bit 1 | data |
| 45 | DRA2 | DRAM address bit 2 | data |
| 46 | DRA3 | DRAM address bit 3 | data |
| 47 | DRA4 | DRAM address bit 4 | data |
| 48 | DRA5 | DRAM address bit 5 | data |
| 49 | DRA6 | DRAM address bit 6 | data |
| 50 | DRA7 | DRAM address bit 7 | data |
| 51 | DRA8 | DRAM address bit 8 | data |
| 52 | VCC | Positive supply | power |
| 53 | NC | No connection | nc |
| 54 | /CAS | DRAM column address strobe | signal |
| 55 | VBB | Substrate bias node, see board schematic | power |
| 56 | DRA9 | DRAM address bit 9 | data |
| 57 | /RAS | DRAM row address strobe | signal |
| 58 | VSS | Ground | ground |
| 59 | A19 | Address bit 19 | data |
| 60 | A1 | Address bit 1 | data |
| 61 | A2 | Address bit 2 | data |
| 62 | A3 | Address bit 3 | data |
| 63 | A4 | Address bit 4 | data |
| 64 | A5 | Address bit 5 | data |
| 65 | A6 | Address bit 6 | data |
| 66 | A7 | Address bit 7 | data |
| 67 | A8 | Address bit 8 | data |
| 68 | A9 | Address bit 9 | data |
| 69 | A10 | Address bit 10 | data |
| 70 | A11 | Address bit 11 | data |
| 71 | A12 | Address bit 12 | data |
| 72 | A13 | Address bit 13 | data |
| 73 | A14 | Address bit 14 | data |
| 74 | A15 | Address bit 15 | data |
| 75 | A16 | Address bit 16 | data |
| 76 | A17 | Address bit 17 | data |
| 77 | A18 | Address bit 18 | data |
| 78 | /LPEN | Light pen strobe | signal |
| 79 | /VSYNC | Vertical sync, active low | signal |
| 80 | /CSYNC | Composite synchronisation | signal |
| 81 | /HSYNC | Horizontal sync, active low | signal |
| 82 | VSS | Ground | ground |
| 83 | DRD15 | Chip RAM data bit 15 | data |
| 84 | DRD14 | Chip RAM data bit 14 | data |

## Key data

- type — AGA DMA and display timing
- interface — Amiga AGA · Chip RAM
