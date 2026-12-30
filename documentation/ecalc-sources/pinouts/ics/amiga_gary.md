# Amiga Gary

Gary decodes the upper 68000 address lines, selects ROM and Chip RAM and controls the interface between Paula and the floppy drive.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. The A500 schematic splits U5 into bus and drive sections. This view unites them in package order. Fat Gary in the A3000 is a different device.

## Evidence

Checked 2026-12-30. Commodore A500 Service Manual, Gary. A500 rev. 6, U5 on CPU and floppy sheets. Commodore A4000 service manual, figures 6-23 and 6-24. Gary schematics U110 and U150.

- <https://amiga.net.au/files/Tech_Amiga/Commodore_Amiga500_Service_Kursus_%28da%29.pdf#page=26>
- <https://amigawiki.org/dnl/schematics/A500_R6.pdf#page=3>
- <https://amigawiki.org/dnl/schematics/A500_R6.pdf#page=5>
- <https://www.amigawiki.de/doku.php?id=de%3Aparts%3Agary>
- <https://bigbookofamigahardware.com/bboah/product.aspx?id=1491>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | GND | Ground | ground |
| 2 | /VPA | Valid peripheral address | signal |
| 3 | /OEL | Enable latched data outputs | signal |
| 4 | /OEB | Enable data buffer outputs | signal |
| 5 | /KBRESET | Keyboard reset | signal |
| 6 | VCC | Positive supply | power |
| 7 | /MTR | Disk drive motor control | signal |
| 8 | DKWE | Disk write enable | signal |
| 9 | /DKWD | Disk write data | data |
| 10 | /LDS | Strobe for lower data byte | signal |
| 11 | /UDS | Strobe for upper data byte | signal |
| 12 | R/W | Read high, write low | signal |
| 13 | /AS | Address strobe | signal |
| 14 | /BGACK | Bus grant acknowledge | signal |
| 15 | /BLIT | Blitter bus request | signal |
| 16 | /SEL | Disk drive select | signal |
| 17 | VCC | Positive supply | power |
| 18 | /REGEN | Enable custom register cycle | signal |
| 19 | /BLISS | Blitter slowdown request | signal |
| 20 | /RAMEN | Enable access to Chip RAM | signal |
| 21 | /ROMEN | Select ROM, active low | signal |
| 22 | /CLKRD | Real-time clock read strobe | signal |
| 23 | /CLKWR | Real-time clock write strobe | signal |
| 24 | GND | Ground | ground |
| 25 | /LATCH | Data latch control | signal |
| 26 | /CDAC | Phase-shifted system clock | signal |
| 27 | CCKQ | Quadrature colour clock | signal |
| 28 | CCK | Colour clock | signal |
| 29 | /OVR | External address decoding override | signal |
| 30 | OVL | Overlay boot ROM at low addresses | signal |
| 31 | XRDY | Expansion ready | signal |
| 32 | /EXRAM | Expansion RAM select | signal |
| 33 | A17 | Address bit 17 | data |
| 34 | A18 | Address bit 18 | data |
| 35 | A19 | Address bit 19 | data |
| 36 | A20 | Address bit 20 | data |
| 37 | A21 | Address bit 21 | data |
| 38 | A22 | Address bit 22 | data |
| 39 | A23 | Address bit 23 | data |
| 40 | GND | Ground | ground |
| 41 | /RST | Reset, active low | signal |
| 42 | /HLT | Processor halt | signal |
| 43 | /DTACK | Data transfer acknowledge | signal |
| 44 | DKWEB | Buffered disk write enable | signal |
| 45 | DKWDB | Buffered disk write data | data |
| 46 | MTRON | Drive motor status | signal |
| 47 | MTRX | External drive motor control | signal |
| 48 | VCC | Positive supply | power |

## Key data

- type — Bus and address decoder
- interface — 68000 · Amiga
