# Amstrad CPC Gate Array 40007 / 40008 / 40010

The gate array combines the CRTC timing with pixel data from RAM. It generates colours, interrupts and the signals that alternate CPU and video access.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. The 40007 and 40008 share a pinout and use a cooling plate. The 40010 has a different pin order, including different supply positions.

## Evidence

Checked 2026-12-30. CPCWiki, Gate Array and ASIC Pin-Outs. Schneider CPC Systembuch, ULA pin tables.

- <https://oldwiki.cpcwiki.eu/index.php/Gate_Array_and_ASIC_Pin-Outs>
- <https://ftpmirror.infania.net/sites/ftp.cpcszene.de/pub/Computer/Amstrad_CPC/CPC-Literatur/Das_Scheider_CPC_Systembuch_4.Auflage%28Woigk%29.pdf#page=184>
- <https://retronik.silicium.org/DOCUMENTS/Info/Amstrad_CPC/Amstrad%20CPC6128%20GT65%20CTM644%20Service%20Manual.pdf#page=17>

## Pin-compatible positions

- 40007 / 40008 — DIP-40
- 40010 — DIP-40. On the 40010 the supplies are at 6 and 25, with returns at 15, 26 and 36. Check the board before fitting it.

## 40007 / 40008

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | /CPUADDR | Select CPU address source | signal |
| 2 | READY | Ready for data transfer | signal |
| 3 | /CAS | DRAM column address strobe | signal |
| 4 | /244EN | Enable 74LS244 bus buffers | signal |
| 5 | /MWE | Memory write enable | signal |
| 6 | /CASADDR | Select column address | signal |
| 7 | /RAS | DRAM row address strobe | signal |
| 8 | XTAL | Oscillator input | signal |
| 9 | VCC2 | +5 V feed via resistor | power |
| 10 | /INT | Interrupt request, active low | signal |
| 11 | /SYNC | Composite synchronisation | signal |
| 12 | /ROMEN | Select ROM, active low | signal |
| 13 | /RAMRD | Read data from RAM | signal |
| 14 | HSYNC | Horizontal sync | signal |
| 15 | VSYNC | Vertical sync | signal |
| 16 | /IORQ | I/O request | signal |
| 17 | /M1 | First machine cycle | signal |
| 18 | /MREQ | Memory request | signal |
| 19 | /RD | Read strobe, active low | signal |
| 20 | A15 | Address bit 15 | data |
| 21 | A14 | Address bit 14 | data |
| 22 | VCC1 | Direct +5 V supply | power |
| 23 | DISPEN | Display enable | signal |
| 24 | D0 | Data bit 0 | data |
| 25 | D1 | Data bit 1 | data |
| 26 | D2 | Data bit 2 | data |
| 27 | D3 | Data bit 3 | data |
| 28 | D4 | Data bit 4 | data |
| 29 | D5 | Data bit 5 | data |
| 30 | D6 | Data bit 6 | data |
| 31 | D7 | Data bit 7 | data |
| 32 | BLUE | Blue video output | signal |
| 33 | VCC2 | +5 V feed via resistor | power |
| 34 | GREEN | Green video output | signal |
| 35 | GND | Ground | ground |
| 36 | RED | Red video output | signal |
| 37 | /RESET | Reset, active low | signal |
| 38 | VCC1 | Direct +5 V supply | power |
| 39 | PHI | Clock output | signal |
| 40 | MA0/CCLK | Character clock and CRTC address timing | signal |

## 40010

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | D5 | Data bit 5 | data |
| 2 | D6 | Data bit 6 | data |
| 3 | D7 | Data bit 7 | data |
| 4 | CCLK | Character clock | signal |
| 5 | /SYNC | Composite synchronisation | signal |
| 6 | VCC | Positive supply | power |
| 7 | /RESET | Reset, active low | signal |
| 8 | BLUE | Blue video output | signal |
| 9 | DISPEN | Display enable | signal |
| 10 | GREEN | Green video output | signal |
| 11 | HSYNC | Horizontal sync | signal |
| 12 | RED | Red video output | signal |
| 13 | VSYNC | Vertical sync | signal |
| 14 | /CPUADDR | Select CPU address source | signal |
| 15 | GND | Ground | ground |
| 16 | /CAS | DRAM column address strobe | signal |
| 17 | /MREQ | Memory request | signal |
| 18 | /IORQ | I/O request | signal |
| 19 | /PHI | Inverted clock | signal |
| 20 | /M1 | First machine cycle | signal |
| 21 | /RD | Read strobe, active low | signal |
| 22 | READY | Ready for data transfer | signal |
| 23 | /244EN | Enable 74LS244 bus buffers | signal |
| 24 | CK16 | 16 MHz clock input | signal |
| 25 | VCC | Positive supply | power |
| 26 | GND | Ground | ground |
| 27 | /ROMEN | Select ROM, active low | signal |
| 28 | A15 | Address bit 15 | data |
| 29 | /RAMRD | Read data from RAM | signal |
| 30 | A14 | Address bit 14 | data |
| 31 | /CASADDR | Select column address | signal |
| 32 | /INT | Interrupt request, active low | signal |
| 33 | /MWE | Memory write enable | signal |
| 34 | /RAS | DRAM row address strobe | signal |
| 35 | D0 | Data bit 0 | data |
| 36 | GND | Ground | ground |
| 37 | D1 | Data bit 1 | data |
| 38 | D2 | Data bit 2 | data |
| 39 | D3 | Data bit 3 | data |
| 40 | D4 | Data bit 4 | data |

## Key data

- type — Video and system logic
- interface — Z80 · 6845 · DRAM · RGB
