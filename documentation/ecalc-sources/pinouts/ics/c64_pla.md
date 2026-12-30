# Commodore 906114-01 / 82S100 / PLS100

The PLA combines address, banking and cartridge signals to select RAM, ROM and I/O in the C64. The signal names here follow the board wiring.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. The C64 needs the correct logic equations. A blank 82S100 or PLS100 will not decode the bus. FE on the programmable parts is unused on the mask version.

## Evidence

Checked 2026-12-30. Thomas Giesel, The C64 PLA Dissected, chapters 2 and 3. Commodore IC pinouts, 906114-01. The Signetics PLS100N and PLS100A have the same numbered functions. The PLCC requires an adapter for the DIP socket. On the board, the enable at pin 19 is /OE.

- <https://skoe.de/docs/c64-dissected/pla/c64_pla_dissected_a4ss.pdf#page=17>
- <https://myoldcomputer.nl/Files/Pinout/ICs_Commodore.pdf#page=2>
- <https://deramp.com/downloads/mfe_archive/050-Component%20Specifications/Signetics-Philips/82S100%20FPGA.pdf#page=1>
- <https://datasheet.octopart.com/PLS100N-NXP-Semiconductors-datasheet-180989342.pdf#page=1>
- <https://datasheet.octopart.com/N82S100-Signetics-datasheet-7280132.pdf#page=2>
- <https://skoe.de/docs/c64-dissected/pla/c64_pla_dissected_a4ss.pdf#page=18>

## Pin-compatible positions

- 906114-01 — DIP-28
- N82S100N / PLS100N / 93459PC — DIP-28

## 906114-01

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | NC | No connection | nc |
| 2 | A13 | Address bit 13 | data |
| 3 | A14 | Address bit 14 | data |
| 4 | A15 | Address bit 15 | data |
| 5 | /VA14 | Inverted video address bit 14 | signal |
| 6 | /CHAREN | Character ROM or I/O mapping | signal |
| 7 | /HIRAM | Upper ROM banking input | signal |
| 8 | /LORAM | Lower ROM banking input | signal |
| 9 | /CAS | DRAM column address strobe | signal |
| 10 | /ROMH | Upper cartridge ROM select | signal |
| 11 | /ROML | Lower cartridge ROM select | signal |
| 12 | /IO | Select I/O area | signal |
| 13 | GR/W | Gated write control for colour RAM | signal |
| 14 | VSS | Ground | ground |
| 15 | /CHAROM | Character ROM select | signal |
| 16 | /KERNAL | Operating system ROM select | signal |
| 17 | /BASIC | BASIC interpreter ROM select | signal |
| 18 | /CASRAM | DRAM column strobe after decoding | signal |
| 19 | /OE | Output enable, active low | signal |
| 20 | VA12 | VIC-II address bit 12 | data |
| 21 | VA13 | VIC-II address bit 13 | data |
| 22 | /GAME | Cartridge mapping input | signal |
| 23 | /EXROM | External ROM cartridge mode | signal |
| 24 | R/W | Read high, write low | signal |
| 25 | /AEC | Inverted CPU address enable | signal |
| 26 | BA | Bus available, low before video DMA | signal |
| 27 | A12 | Address bit 12 | data |
| 28 | VCC | Positive supply | power |

## N82S100N / PLS100N / 93459PC

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | FE | Programming enable for field-programmable PLA | signal |
| 2 | A13 | Address bit 13 | data |
| 3 | A14 | Address bit 14 | data |
| 4 | A15 | Address bit 15 | data |
| 5 | /VA14 | Inverted video address bit 14 | signal |
| 6 | /CHAREN | Character ROM or I/O mapping | signal |
| 7 | /HIRAM | Upper ROM banking input | signal |
| 8 | /LORAM | Lower ROM banking input | signal |
| 9 | /CAS | DRAM column address strobe | signal |
| 10 | /ROMH | Upper cartridge ROM select | signal |
| 11 | /ROML | Lower cartridge ROM select | signal |
| 12 | /IO | Select I/O area | signal |
| 13 | GR/W | Gated write control for colour RAM | signal |
| 14 | VSS | Ground | ground |
| 15 | /CHAROM | Character ROM select | signal |
| 16 | /KERNAL | Operating system ROM select | signal |
| 17 | /BASIC | BASIC interpreter ROM select | signal |
| 18 | /CASRAM | DRAM column strobe after decoding | signal |
| 19 | /OE | Output enable, active low | signal |
| 20 | VA12 | VIC-II address bit 12 | data |
| 21 | VA13 | VIC-II address bit 13 | data |
| 22 | /GAME | Cartridge mapping input | signal |
| 23 | /EXROM | External ROM cartridge mode | signal |
| 24 | R/W | Read high, write low | signal |
| 25 | /AEC | Inverted CPU address enable | signal |
| 26 | BA | Bus available, low before video DMA | signal |
| 27 | A12 | Address bit 12 | data |
| 28 | VCC | Positive supply | power |

## Key data

- type — Programmable logic array
- interface — C64 · 16 × 8
