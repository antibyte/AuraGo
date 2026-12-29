# Sinclair ZX Spectrum 16K / 48K · Edge

Rear expansion bus of the original rubber-key Spectrum. U denotes the upper side and L the lower side.

Drawing reference — Card edge, end on. The opposite face mirrors these positions. Count from right to left at the computer. Position 5 is the key on both sides. Check the revision before using the supply and video lines.

## Evidence

Sinclair ZX Spectrum Service Manual, Issue 3 circuit diagram · Sinclair Wiki, 16K/48K edge connector

- <https://sinclair.wiki.zxnet.co.uk/wiki/ZX_Spectrum_16K/48K_edge_connector>
- <https://k1.spdns.de/Vintage/Sinclair/82/Sinclair%20ZX%20Spectrum/Repair/ZX%20Spectrum%20Service%20Manual%20%28OCRed%29.pdf>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| U1 | A15 | Address bit 15 | data |
| U2 | A13 | Address bit 13 | data |
| U3 | D7 | Data bit 7 | data |
| U4 | NC | No connection | nc |
| U6 | D0 | Data bit 0 | data |
| U7 | D1 | Data bit 1 | data |
| U8 | D2 | Data bit 2 | data |
| U9 | D6 | Data bit 6 | data |
| U10 | D5 | Data bit 5 | data |
| U11 | D3 | Data bit 3 | data |
| U12 | D4 | Data bit 4 | data |
| U13 | /INT | Interrupt request, active low | signal |
| U14 | /NMI | Non-maskable interrupt | signal |
| U15 | /HALT | Processor halt, active low | signal |
| U16 | /MREQ | Memory request | signal |
| U17 | /IORQ | I/O request | signal |
| U18 | /RD | Read strobe, active low | signal |
| U19 | /WR | Write strobe, active low | signal |
| U20 | -5V | −5 V bias supply | power |
| U21 | /WAIT | Extend the bus cycle | signal |
| U22 | +12V | +12 V supply | power |
| U23 | 12VAC | Oscillating converter node | power |
| U24 | /M1 | First machine cycle | signal |
| U25 | /RFSH | Memory refresh | signal |
| U26 | A8 | Address bit 8 | data |
| U27 | A10 | Address bit 10 | data |
| U28 | NC | No connection | nc |
| L1 | A14 | Address bit 14 | data |
| L2 | A12 | Address bit 12 | data |
| L3 | +5V | +5 V supply | power |
| L4 | +9V | Unregulated supply input, nominally 9 V | power |
| L6 | GND | Ground | ground |
| L7 | GND | Ground | ground |
| L8 | CLK | System clock | signal |
| L9 | A0 | Address bit 0 | data |
| L10 | A1 | Address bit 1 | data |
| L11 | A2 | Address bit 2 | data |
| L12 | A3 | Address bit 3 | data |
| L13 | /IORQULA | I/O request at the ULA | signal |
| L14 | GND | Ground | ground |
| L15 | VIDEO | Composite video output | signal |
| L16 | /Y | Inverted luminance | signal |
| L17 | V | Colour difference signal | signal |
| L18 | U | Colour difference signal | signal |
| L19 | /BUSRQ | Bus request | signal |
| L20 | /RESET | Reset, active low | signal |
| L21 | A7 | Address bit 7 | data |
| L22 | A6 | Address bit 6 | data |
| L23 | A5 | Address bit 5 | data |
| L24 | A4 | Address bit 4 | data |
| L25 | /ROMCS | On-board ROM selection | signal |
| L26 | /BUSACK | Bus grant acknowledge | signal |
| L27 | A9 | Address bit 9 | data |
| L28 | A11 | Address bit 11 | data |

## Key data

- type — 2 × 28 · 2.54 mm
- interface — Z80 / ULA
