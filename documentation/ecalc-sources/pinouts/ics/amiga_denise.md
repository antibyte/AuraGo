# Amiga Denise 8362 / 8373

Denise assembles pixels from bitplanes and sprites and drives the digital RGB outputs. Two pairs of inputs track mouse movement.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. The original 8362 leaves contacts 32 and 34 unused. The ECS 8373 uses them for blanking and an additional clock in the dual-row version.

## Evidence

Checked 2026-12-30. Commodore A500 Service Manual, Denise. A1000 Component Level Repair. ECS Denise specification, 1.2.

- <https://amiga.net.au/files/Tech_Amiga/Commodore_Amiga500_Service_Kursus_%28da%29.pdf#page=24>
- <https://amiga.net.au/files/Tech_Amiga/Commodore_Amiga_Computer_Model_1000_Assembly_and_Component_Level_Repair.pdf#page=38>
- <https://www.amigawiki.de/doku.php?id=de%3Aparts%3Adenise>
- <https://www.amigawiki.org/lib/exe/fetch.php?media=de%3Aparts%3Adenise_specs.pdf#page=3>
- <https://amigawiki.org/dnl/schematics/A500_R6.pdf#page=6>

## Pin-compatible positions

- 8362R8 — DIP-48
- 8373R4 — DIP-48. On the ECS device, CBL controls composite blanking and CDAC supplies a quadrature clock. Follow the board revision for those signals.

## 8362R8

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | D6 | Data bit 6 | data |
| 2 | D5 | Data bit 5 | data |
| 3 | D4 | Data bit 4 | data |
| 4 | D3 | Data bit 3 | data |
| 5 | D2 | Data bit 2 | data |
| 6 | D1 | Data bit 1 | data |
| 7 | D0 | Data bit 0 | data |
| 8 | M1H | Mouse 1 horizontal input | io |
| 9 | M0H | Mouse 0 horizontal input | io |
| 10 | RGA8 | Custom register address bit 8 | data |
| 11 | RGA7 | Custom register address bit 7 | data |
| 12 | RGA6 | Custom register address bit 6 | data |
| 13 | RGA5 | Custom register address bit 5 | data |
| 14 | RGA4 | Custom register address bit 4 | data |
| 15 | RGA3 | Custom register address bit 3 | data |
| 16 | RGA2 | Custom register address bit 2 | data |
| 17 | RGA1 | Custom register address bit 1 | data |
| 18 | /BURST | Colour burst output | signal |
| 19 | VCC | Positive supply | power |
| 20 | R0 | Red video bit 0 | data |
| 21 | R1 | Red video bit 1 | data |
| 22 | R2 | Red video bit 2 | data |
| 23 | R3 | Red video bit 3 | data |
| 24 | B0 | Blue video bit 0 | data |
| 25 | B1 | Blue video bit 1 | data |
| 26 | B2 | Blue video bit 2 | data |
| 27 | B3 | Blue video bit 3 | data |
| 28 | G0 | Green video bit 0 | data |
| 29 | G1 | Green video bit 1 | data |
| 30 | G2 | Green video bit 2 | data |
| 31 | G3 | Green video bit 3 | data |
| 32 | NC | No connection | nc |
| 33 | /ZD | Background pixel indicator | signal |
| 34 | NC | No connection | nc |
| 35 | 7M | System clock, about 7 MHz | signal |
| 36 | CCK | Colour clock | signal |
| 37 | VSS | Ground | ground |
| 38 | M0V | Mouse 0 vertical input | io |
| 39 | M1V | Mouse 1 vertical input | io |
| 40 | D15 | Data bit 15 | data |
| 41 | D14 | Data bit 14 | data |
| 42 | D13 | Data bit 13 | data |
| 43 | D12 | Data bit 12 | data |
| 44 | D11 | Data bit 11 | data |
| 45 | D10 | Data bit 10 | data |
| 46 | D9 | Data bit 9 | data |
| 47 | D8 | Data bit 8 | data |
| 48 | D7 | Data bit 7 | data |

## 8373R4

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | D6 | Data bit 6 | data |
| 2 | D5 | Data bit 5 | data |
| 3 | D4 | Data bit 4 | data |
| 4 | D3 | Data bit 3 | data |
| 5 | D2 | Data bit 2 | data |
| 6 | D1 | Data bit 1 | data |
| 7 | D0 | Data bit 0 | data |
| 8 | M1H | Mouse 1 horizontal input | io |
| 9 | M0H | Mouse 0 horizontal input | io |
| 10 | RGA8 | Custom register address bit 8 | data |
| 11 | RGA7 | Custom register address bit 7 | data |
| 12 | RGA6 | Custom register address bit 6 | data |
| 13 | RGA5 | Custom register address bit 5 | data |
| 14 | RGA4 | Custom register address bit 4 | data |
| 15 | RGA3 | Custom register address bit 3 | data |
| 16 | RGA2 | Custom register address bit 2 | data |
| 17 | RGA1 | Custom register address bit 1 | data |
| 18 | /BURST | Colour burst output | signal |
| 19 | VCC | Positive supply | power |
| 20 | R0 | Red video bit 0 | data |
| 21 | R1 | Red video bit 1 | data |
| 22 | R2 | Red video bit 2 | data |
| 23 | R3 | Red video bit 3 | data |
| 24 | B0 | Blue video bit 0 | data |
| 25 | B1 | Blue video bit 1 | data |
| 26 | B2 | Blue video bit 2 | data |
| 27 | B3 | Blue video bit 3 | data |
| 28 | G0 | Green video bit 0 | data |
| 29 | G1 | Green video bit 1 | data |
| 30 | G2 | Green video bit 2 | data |
| 31 | G3 | Green video bit 3 | data |
| 32 | /CBL | Composite blanking input | signal |
| 33 | /ZD | Background pixel indicator | signal |
| 34 | /CDAC | Phase-shifted system clock | signal |
| 35 | 7M | System clock, about 7 MHz | signal |
| 36 | CCK | Colour clock | signal |
| 37 | VSS | Ground | ground |
| 38 | M0V | Mouse 0 vertical input | io |
| 39 | M1V | Mouse 1 vertical input | io |
| 40 | D15 | Data bit 15 | data |
| 41 | D14 | Data bit 14 | data |
| 42 | D13 | Data bit 13 | data |
| 43 | D12 | Data bit 12 | data |
| 44 | D11 | Data bit 11 | data |
| 45 | D10 | Data bit 10 | data |
| 46 | D9 | Data bit 9 | data |
| 47 | D8 | Data bit 8 | data |
| 48 | D7 | Data bit 7 | data |

## Key data

- type — Video and sprite controller
- interface — OCS / ECS · RGB
