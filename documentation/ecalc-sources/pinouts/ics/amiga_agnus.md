# Amiga Agnus 8370 / 8371 / 8372 / 8375

Agnus arbitrates access to Chip RAM and schedules DMA for graphics, sound and the disk drive. The Copper controls display registers while the Blitter copies and combines bitmaps.

Drawing reference — Top view. The opposite face mirrors these positions. Identify the complete part number and motherboard first. Even the 8375 family includes incompatible pinouts. The early 8361 and 8367 belong to the A1000 generation.

## Evidence

Checked 2026-12-30. Commodore A500 Service Manual, Fat Agnus. A500 rev. 6 and A600 schematics. Amiga Wiki, Agnus pinouts.

- <https://amiga.net.au/files/Tech_Amiga/Commodore_Amiga500_Service_Kursus_%28da%29.pdf#page=23>
- <https://www.amigawiki.de/doku.php?id=de%3Aparts%3Aagnus_pinout>
- <https://www.amigawiki.de/doku.php?id=de%3Aparts%3Aagnus>
- <https://amigawiki.org/dnl/schematics/A500_R6.pdf#page=3>
- <https://www.amigawiki.org/dnl/schematics/A600_R1.5.pdf#page=3>
- <https://amiga.net.au/files/Tech_Amiga/Commodore_Amiga_Agnus_replacement_ocr.pdf#page=1>
- <https://www.amigawiki.org/dnl/schematics/A3000.pdf#page=5>
- <https://www.amigawiki.org/lib/exe/fetch.php?media=de%3Aparts%3Aagnus-history.pdf#page=1>
- <https://www.amigawiki.org/lib/exe/fetch.php?media=de%3Aparts%3Aagnus-history.pdf#page=2>
- <https://www.amigawiki.org/dnl/schematics/A600_R1.5.pdf#page=13>

The perimeter follows the pin numbers in the manufacturer’s top view. Count the contacts on each side before locating the first contact.

## Pin-compatible positions

- 8371 / 8370 — PLCC-84
- 8372A — PLCC-84. On the 1 MiB A500 configuration pin 41 selects television timing. Check the memory and jumper configuration on the board.
- 8372B — PLCC-84. On the A3000 the 2 MiB Agnus uses contact 35 for A20 and 56 for DRA9. Check the memory configuration and television standard jumper.
- 8375 · 318069-10 / 8375 · 318069-11 — PLCC-84. On this A600 version the substrate bias connection replaces the 14 MHz output at contact 40. Check the suffix and the clock circuit first.
- 8375 · 318069-12 / 8375 · 318069-13 — PLCC-84. This revision keeps the 14 MHz output at contact 40. It is not the VBB variant. Check the suffix printed below the part name.
- 8375 · 318069-16 / 8375 · 318069-17 — PLCC-84. For the 1 MiB replacement, Commodore reassigned pin 41 to substrate bias. Follow the service bulletin for the specific board revision.

## 8371 / 8370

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
| 17 | /INT3 | Level 3 interrupt | signal |
| 18 | DMAL | DMA requests from Paula | signal |
| 19 | /BLS | Blitter slowdown request | signal |
| 20 | /DBR | Blitter bus request | signal |
| 21 | /WE | Write strobe, active low | signal |
| 22 | R/W | Read high, write low | signal |
| 23 | /REGEN | Enable custom register cycle | signal |
| 24 | /AS | Address strobe | signal |
| 25 | /RAMEN | Enable access to Chip RAM | signal |
| 26 | RGA8 | Custom register address bit 8 | data |
| 27 | RGA7 | Custom register address bit 7 | data |
| 28 | RGA6 | Custom register address bit 6 | data |
| 29 | RGA5 | Custom register address bit 5 | data |
| 30 | RGA4 | Custom register address bit 4 | data |
| 31 | RGA3 | Custom register address bit 3 | data |
| 32 | RGA2 | Custom register address bit 2 | data |
| 33 | RGA1 | Custom register address bit 1 | data |
| 34 | 28M | Master clock, about 28 MHz | signal |
| 35 | XCLK | External synchronisation clock | signal |
| 36 | /XCLKEN | Select external clock | signal |
| 37 | /CDAC | Phase-shifted system clock | signal |
| 38 | 7M | System clock, about 7 MHz | signal |
| 39 | CCKQ | Quadrature colour clock | signal |
| 40 | CCK | Colour clock | signal |
| 41 | TEST | Factory test input | signal |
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
| 52 | /LDS | Strobe for lower data byte | signal |
| 53 | /UDS | Strobe for upper data byte | signal |
| 54 | /CASL | Lower byte column strobe | signal |
| 55 | /CASU | Upper byte column strobe | signal |
| 56 | /RAS1 | Row strobe for RAM bank 1 | signal |
| 57 | /RAS0 | Row strobe for RAM bank 0 | signal |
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

## 8372A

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
| 17 | /INT3 | Level 3 interrupt | signal |
| 18 | DMAL | DMA requests from Paula | signal |
| 19 | /BLS | Blitter slowdown request | signal |
| 20 | /DBR | Blitter bus request | signal |
| 21 | /WE | Write strobe, active low | signal |
| 22 | R/W | Read high, write low | signal |
| 23 | /REGEN | Enable custom register cycle | signal |
| 24 | /AS | Address strobe | signal |
| 25 | /RAMEN | Enable access to Chip RAM | signal |
| 26 | RGA8 | Custom register address bit 8 | data |
| 27 | RGA7 | Custom register address bit 7 | data |
| 28 | RGA6 | Custom register address bit 6 | data |
| 29 | RGA5 | Custom register address bit 5 | data |
| 30 | RGA4 | Custom register address bit 4 | data |
| 31 | RGA3 | Custom register address bit 3 | data |
| 32 | RGA2 | Custom register address bit 2 | data |
| 33 | RGA1 | Custom register address bit 1 | data |
| 34 | 28M | Master clock, about 28 MHz | signal |
| 35 | XCLK | External synchronisation clock | signal |
| 36 | /XCLKEN | Select external clock | signal |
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
| 52 | /LDS | Strobe for lower data byte | signal |
| 53 | /UDS | Strobe for upper data byte | signal |
| 54 | /CASL | Lower byte column strobe | signal |
| 55 | /CASU | Upper byte column strobe | signal |
| 56 | /RAS1 | Row strobe for RAM bank 1 | signal |
| 57 | /RAS0 | Row strobe for RAM bank 0 | signal |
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

## 8372B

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
| 17 | /INT3 | Level 3 interrupt | signal |
| 18 | DMAL | DMA requests from Paula | signal |
| 19 | /BLS | Blitter slowdown request | signal |
| 20 | /DBR | Blitter bus request | signal |
| 21 | /WE | Write strobe, active low | signal |
| 22 | R/W | Read high, write low | signal |
| 23 | /REGEN | Enable custom register cycle | signal |
| 24 | /AS | Address strobe | signal |
| 25 | /RAMEN | Enable access to Chip RAM | signal |
| 26 | RGA8 | Custom register address bit 8 | data |
| 27 | RGA7 | Custom register address bit 7 | data |
| 28 | RGA6 | Custom register address bit 6 | data |
| 29 | RGA5 | Custom register address bit 5 | data |
| 30 | RGA4 | Custom register address bit 4 | data |
| 31 | RGA3 | Custom register address bit 3 | data |
| 32 | RGA2 | Custom register address bit 2 | data |
| 33 | RGA1 | Custom register address bit 1 | data |
| 34 | 28M | Master clock, about 28 MHz | signal |
| 35 | A20 | Address bit 20 | data |
| 36 | /XCLKEN | Select external clock | signal |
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
| 52 | /LDS | Strobe for lower data byte | signal |
| 53 | /UDS | Strobe for upper data byte | signal |
| 54 | /CASL | Lower byte column strobe | signal |
| 55 | /CASU | Upper byte column strobe | signal |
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

## 8375 · 318069-10 / 8375 · 318069-11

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
| 17 | /INT3 | Level 3 interrupt | signal |
| 18 | DMAL | DMA requests from Paula | signal |
| 19 | /BLS | Blitter slowdown request | signal |
| 20 | /DBR | Blitter bus request | signal |
| 21 | /WE | Write strobe, active low | signal |
| 22 | R/W | Read high, write low | signal |
| 23 | /REGEN | Enable custom register cycle | signal |
| 24 | /AS | Address strobe | signal |
| 25 | /RAMEN | Enable access to Chip RAM | signal |
| 26 | RGA8 | Custom register address bit 8 | data |
| 27 | RGA7 | Custom register address bit 7 | data |
| 28 | RGA6 | Custom register address bit 6 | data |
| 29 | RGA5 | Custom register address bit 5 | data |
| 30 | RGA4 | Custom register address bit 4 | data |
| 31 | RGA3 | Custom register address bit 3 | data |
| 32 | RGA2 | Custom register address bit 2 | data |
| 33 | RGA1 | Custom register address bit 1 | data |
| 34 | 28M | Master clock, about 28 MHz | signal |
| 35 | A20 | Address bit 20 | data |
| 36 | /CDAC | Phase-shifted system clock | signal |
| 37 | 7M | System clock, about 7 MHz | signal |
| 38 | CCKQ | Quadrature colour clock | signal |
| 39 | CCK | Colour clock | signal |
| 40 | VBB | Substrate bias node, see board schematic | power |
| 41 | VSS | Ground | ground |
| 42 | DRA0 | DRAM address bit 0 | data |
| 43 | DRA1 | DRAM address bit 1 | data |
| 44 | DRA2 | DRAM address bit 2 | data |
| 45 | DRA3 | DRAM address bit 3 | data |
| 46 | DRA4 | DRAM address bit 4 | data |
| 47 | DRA5 | DRAM address bit 5 | data |
| 48 | DRA6 | DRAM address bit 6 | data |
| 49 | DRA7 | DRAM address bit 7 | data |
| 50 | DRA8 | DRAM address bit 8 | data |
| 51 | /LDS | Strobe for lower data byte | signal |
| 52 | /UDS | Strobe for upper data byte | signal |
| 53 | /CASL | Lower byte column strobe | signal |
| 54 | /CASU | Upper byte column strobe | signal |
| 55 | DRA9 | DRAM address bit 9 | data |
| 56 | /RAS1 | Row strobe for RAM bank 1 | signal |
| 57 | /RAS0 | Row strobe for RAM bank 0 | signal |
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

## 8375 · 318069-12 / 8375 · 318069-13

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
| 17 | /INT3 | Level 3 interrupt | signal |
| 18 | DMAL | DMA requests from Paula | signal |
| 19 | /BLS | Blitter slowdown request | signal |
| 20 | /DBR | Blitter bus request | signal |
| 21 | /WE | Write strobe, active low | signal |
| 22 | R/W | Read high, write low | signal |
| 23 | /REGEN | Enable custom register cycle | signal |
| 24 | /AS | Address strobe | signal |
| 25 | /RAMEN | Enable access to Chip RAM | signal |
| 26 | RGA8 | Custom register address bit 8 | data |
| 27 | RGA7 | Custom register address bit 7 | data |
| 28 | RGA6 | Custom register address bit 6 | data |
| 29 | RGA5 | Custom register address bit 5 | data |
| 30 | RGA4 | Custom register address bit 4 | data |
| 31 | RGA3 | Custom register address bit 3 | data |
| 32 | RGA2 | Custom register address bit 2 | data |
| 33 | RGA1 | Custom register address bit 1 | data |
| 34 | 28M | Master clock, about 28 MHz | signal |
| 35 | A20 | Address bit 20 | data |
| 36 | /CDAC | Phase-shifted system clock | signal |
| 37 | 7M | System clock, about 7 MHz | signal |
| 38 | CCKQ | Quadrature colour clock | signal |
| 39 | CCK | Colour clock | signal |
| 40 | 14M | Clock at about 14 MHz | signal |
| 41 | VSS | Ground | ground |
| 42 | DRA0 | DRAM address bit 0 | data |
| 43 | DRA1 | DRAM address bit 1 | data |
| 44 | DRA2 | DRAM address bit 2 | data |
| 45 | DRA3 | DRAM address bit 3 | data |
| 46 | DRA4 | DRAM address bit 4 | data |
| 47 | DRA5 | DRAM address bit 5 | data |
| 48 | DRA6 | DRAM address bit 6 | data |
| 49 | DRA7 | DRAM address bit 7 | data |
| 50 | DRA8 | DRAM address bit 8 | data |
| 51 | /LDS | Strobe for lower data byte | signal |
| 52 | /UDS | Strobe for upper data byte | signal |
| 53 | /CASL | Lower byte column strobe | signal |
| 54 | /CASU | Upper byte column strobe | signal |
| 55 | DRA9 | DRAM address bit 9 | data |
| 56 | /RAS1 | Row strobe for RAM bank 1 | signal |
| 57 | /RAS0 | Row strobe for RAM bank 0 | signal |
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

## 8375 · 318069-16 / 8375 · 318069-17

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
| 17 | /INT3 | Level 3 interrupt | signal |
| 18 | DMAL | DMA requests from Paula | signal |
| 19 | /BLS | Blitter slowdown request | signal |
| 20 | /DBR | Blitter bus request | signal |
| 21 | /WE | Write strobe, active low | signal |
| 22 | R/W | Read high, write low | signal |
| 23 | /REGEN | Enable custom register cycle | signal |
| 24 | /AS | Address strobe | signal |
| 25 | /RAMEN | Enable access to Chip RAM | signal |
| 26 | RGA8 | Custom register address bit 8 | data |
| 27 | RGA7 | Custom register address bit 7 | data |
| 28 | RGA6 | Custom register address bit 6 | data |
| 29 | RGA5 | Custom register address bit 5 | data |
| 30 | RGA4 | Custom register address bit 4 | data |
| 31 | RGA3 | Custom register address bit 3 | data |
| 32 | RGA2 | Custom register address bit 2 | data |
| 33 | RGA1 | Custom register address bit 1 | data |
| 34 | 28M | Master clock, about 28 MHz | signal |
| 35 | XCLK | External synchronisation clock | signal |
| 36 | /XCLKEN | Select external clock | signal |
| 37 | /CDAC | Phase-shifted system clock | signal |
| 38 | 7M | System clock, about 7 MHz | signal |
| 39 | CCKQ | Quadrature colour clock | signal |
| 40 | CCK | Colour clock | signal |
| 41 | VBB | Substrate bias node, see board schematic | power |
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
| 52 | /LDS | Strobe for lower data byte | signal |
| 53 | /UDS | Strobe for upper data byte | signal |
| 54 | /CASL | Lower byte column strobe | signal |
| 55 | /CASU | Upper byte column strobe | signal |
| 56 | /RAS1 | Row strobe for RAM bank 1 | signal |
| 57 | /RAS0 | Row strobe for RAM bank 0 | signal |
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

- type — DMA, Blitter and Copper
- interface — Amiga · Chip RAM
