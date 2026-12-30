# Atari ST Shifter

The Shifter fetches words of display data and converts bitplanes into colour indices. The original ST has three digital outputs per colour and a separate monochrome signal.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. On the original gate-array version XTL1 receives 32 MHz. Later Shifters reuse contacts or add sound. Check the full marking before exchanging chips.

## Evidence

Checked 2026-12-30. Atari ST Internals, fig. 1.2-3. SAMS Computerfacts 520ST, U31. Mega ST C100166 sheet 6. STE service manual, U401.

- <https://www.atarimania.com/documents/Atari-ST-Internals.pdf#page=24>
- <https://markfixesstuff.com/wp-content/uploads/2026/10/SAMS-Computerfacts-CSCS12-Atari-520ST.pdf#page=24>
- <https://mikrosk.github.io/doitarchive/doit_st/0801.htm>
- <https://ftp.pigwa.net/stuff/collections/AtariSTarchive/unpacked/Atari%20Document%20Archive/Mega_ST_Schematic_1986_Atari_text.pdf#page=6>
- <https://www.exxosforum.co.uk/forum/viewtopic.php?t=5322>

## Pin-compatible positions

- C025914-38A — DIP-40
- C070713 — DIP-40. On the C070713, BLANK takes the place of XTL0. The board still needs the three external resistor networks for RGB.

## C025914-38A

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | XTL0 | Oscillator terminal 0 | signal |
| 2 | XTL1 | 32 MHz clock input | signal |
| 3 | D0 | Data bit 0 | data |
| 4 | D1 | Data bit 1 | data |
| 5 | D2 | Data bit 2 | data |
| 6 | D3 | Data bit 3 | data |
| 7 | D4 | Data bit 4 | data |
| 8 | D5 | Data bit 5 | data |
| 9 | D6 | Data bit 6 | data |
| 10 | D7 | Data bit 7 | data |
| 11 | /LOAD | Latch display data | signal |
| 12 | D8 | Data bit 8 | data |
| 13 | D9 | Data bit 9 | data |
| 14 | D10 | Data bit 10 | data |
| 15 | D11 | Data bit 11 | data |
| 16 | D12 | Data bit 12 | data |
| 17 | D13 | Data bit 13 | data |
| 18 | D14 | Data bit 14 | data |
| 19 | D15 | Data bit 15 | data |
| 20 | GND | Ground | ground |
| 21 | B2 | Blue video bit 2 | data |
| 22 | B1 | Blue video bit 1 | data |
| 23 | B0 | Blue video bit 0 | data |
| 24 | G2 | Green video bit 2 | data |
| 25 | G1 | Green video bit 1 | data |
| 26 | G0 | Green video bit 0 | data |
| 27 | R2 | Red video bit 2 | data |
| 28 | R1 | Red video bit 1 | data |
| 29 | R0 | Red video bit 0 | data |
| 30 | MONO | Monochrome video output | signal |
| 31 | R/W | Read high, write low | signal |
| 32 | A5 | Address bit 5 | data |
| 33 | A4 | Address bit 4 | data |
| 34 | A3 | Address bit 3 | data |
| 35 | A2 | Address bit 2 | data |
| 36 | A1 | Address bit 1 | data |
| 37 | DE | Display enable | signal |
| 38 | /CS | Chip select, active low | signal |
| 39 | 16M | 16 MHz clock output | signal |
| 40 | VCC | Positive supply | power |

## C070713

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | /BLANK | Display blanking signal | signal |
| 2 | XTL1 | 32 MHz clock input | signal |
| 3 | D0 | Data bit 0 | data |
| 4 | D1 | Data bit 1 | data |
| 5 | D2 | Data bit 2 | data |
| 6 | D3 | Data bit 3 | data |
| 7 | D4 | Data bit 4 | data |
| 8 | D5 | Data bit 5 | data |
| 9 | D6 | Data bit 6 | data |
| 10 | D7 | Data bit 7 | data |
| 11 | /LOAD | Latch display data | signal |
| 12 | D8 | Data bit 8 | data |
| 13 | D9 | Data bit 9 | data |
| 14 | D10 | Data bit 10 | data |
| 15 | D11 | Data bit 11 | data |
| 16 | D12 | Data bit 12 | data |
| 17 | D13 | Data bit 13 | data |
| 18 | D14 | Data bit 14 | data |
| 19 | D15 | Data bit 15 | data |
| 20 | GND | Ground | ground |
| 21 | B2 | Blue video bit 2 | data |
| 22 | B1 | Blue video bit 1 | data |
| 23 | B0 | Blue video bit 0 | data |
| 24 | G2 | Green video bit 2 | data |
| 25 | G1 | Green video bit 1 | data |
| 26 | G0 | Green video bit 0 | data |
| 27 | R2 | Red video bit 2 | data |
| 28 | R1 | Red video bit 1 | data |
| 29 | R0 | Red video bit 0 | data |
| 30 | MONO | Monochrome video output | signal |
| 31 | R/W | Read high, write low | signal |
| 32 | A5 | Address bit 5 | data |
| 33 | A4 | Address bit 4 | data |
| 34 | A3 | Address bit 3 | data |
| 35 | A2 | Address bit 2 | data |
| 36 | A1 | Address bit 1 | data |
| 37 | DE | Display enable | signal |
| 38 | /CS | Chip select, active low | signal |
| 39 | 16M | 16 MHz clock output | signal |
| 40 | VCC | Positive supply | power |

## Key data

- type — Video shift register and palette
- interface — Atari ST · RGB
