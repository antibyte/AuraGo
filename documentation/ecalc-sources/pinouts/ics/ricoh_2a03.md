# Ricoh RP2A03 / RP2A07

This 6502 derivative combines a CPU without decimal arithmetic with the NES audio unit. AD1 carries the two pulse channels, AD2 the other three voices.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. Check pin 30 against the suffix. Early chips leave it open, the E and PAL versions use /RDY and later NTSC parts use a test input. The CPU clock divider is 12 for NTSC and 16 for PAL.

## Evidence

Checked 2026-12-30. NESdev CPU pinout and chip revisions. Martin Korth, Everynes, CPU and PPU pinouts.

- <https://www.nesdev.org/wiki/CPU_pin_out_and_signal_description>
- <https://www.nesdev.org/wiki/CPU_variants>
- <https://d1.amobbs.com/bbs_upload782111/files_28/ourdev_551332.pdf#page=103>

## Pin-compatible positions

- RP2A03G / RP2A03H — DIP-40
- RP2A03 — DIP-40 / CDIP-40
- RP2A03E / RP2A07 / RP2A07A — DIP-40

## RP2A03G / RP2A03H

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | AD1 | Mixed output of both pulse channels | signal |
| 2 | AD2 | Triangle, noise and DPCM audio output | signal |
| 3 | /RST | Reset, active low | signal |
| 4 | A0 | Address bit 0 | data |
| 5 | A1 | Address bit 1 | data |
| 6 | A2 | Address bit 2 | data |
| 7 | A3 | Address bit 3 | data |
| 8 | A4 | Address bit 4 | data |
| 9 | A5 | Address bit 5 | data |
| 10 | A6 | Address bit 6 | data |
| 11 | A7 | Address bit 7 | data |
| 12 | A8 | Address bit 8 | data |
| 13 | A9 | Address bit 9 | data |
| 14 | A10 | Address bit 10 | data |
| 15 | A11 | Address bit 11 | data |
| 16 | A12 | Address bit 12 | data |
| 17 | A13 | Address bit 13 | data |
| 18 | A14 | Address bit 14 | data |
| 19 | A15 | Address bit 15 | data |
| 20 | GND | Ground | ground |
| 21 | D7 | Data bit 7 | data |
| 22 | D6 | Data bit 6 | data |
| 23 | D5 | Data bit 5 | data |
| 24 | D4 | Data bit 4 | data |
| 25 | D3 | Data bit 3 | data |
| 26 | D2 | Data bit 2 | data |
| 27 | D1 | Data bit 1 | data |
| 28 | D0 | Data bit 0 | data |
| 29 | CLK | System clock | signal |
| 30 | TST | Test mode, normally low | signal |
| 31 | M2 | Memory timing output | signal |
| 32 | /IRQ | Interrupt request, active low | signal |
| 33 | /NMI | Non-maskable interrupt | signal |
| 34 | R/W | Read high, write low | signal |
| 35 | /OE2 | Read enable for controller port 2 | signal |
| 36 | /OE1 | Read enable for controller port 1 | signal |
| 37 | OUT2 | Output bit 2 latched at $4016 | data |
| 38 | OUT1 | Output bit 1 latched at $4016 | data |
| 39 | OUT0 | Controller strobe from bit 0 of $4016 | data |
| 40 | VCC | Positive supply | power |

## RP2A03

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | AD1 | Mixed output of both pulse channels | signal |
| 2 | AD2 | Triangle, noise and DPCM audio output | signal |
| 3 | /RST | Reset, active low | signal |
| 4 | A0 | Address bit 0 | data |
| 5 | A1 | Address bit 1 | data |
| 6 | A2 | Address bit 2 | data |
| 7 | A3 | Address bit 3 | data |
| 8 | A4 | Address bit 4 | data |
| 9 | A5 | Address bit 5 | data |
| 10 | A6 | Address bit 6 | data |
| 11 | A7 | Address bit 7 | data |
| 12 | A8 | Address bit 8 | data |
| 13 | A9 | Address bit 9 | data |
| 14 | A10 | Address bit 10 | data |
| 15 | A11 | Address bit 11 | data |
| 16 | A12 | Address bit 12 | data |
| 17 | A13 | Address bit 13 | data |
| 18 | A14 | Address bit 14 | data |
| 19 | A15 | Address bit 15 | data |
| 20 | GND | Ground | ground |
| 21 | D7 | Data bit 7 | data |
| 22 | D6 | Data bit 6 | data |
| 23 | D5 | Data bit 5 | data |
| 24 | D4 | Data bit 4 | data |
| 25 | D3 | Data bit 3 | data |
| 26 | D2 | Data bit 2 | data |
| 27 | D1 | Data bit 1 | data |
| 28 | D0 | Data bit 0 | data |
| 29 | CLK | System clock | signal |
| 30 | NC | No connection | nc |
| 31 | M2 | Memory timing output | signal |
| 32 | /IRQ | Interrupt request, active low | signal |
| 33 | /NMI | Non-maskable interrupt | signal |
| 34 | R/W | Read high, write low | signal |
| 35 | /OE2 | Read enable for controller port 2 | signal |
| 36 | /OE1 | Read enable for controller port 1 | signal |
| 37 | OUT2 | Output bit 2 latched at $4016 | data |
| 38 | OUT1 | Output bit 1 latched at $4016 | data |
| 39 | OUT0 | Controller strobe from bit 0 of $4016 | data |
| 40 | VCC | Positive supply | power |

## RP2A03E / RP2A07 / RP2A07A

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | AD1 | Mixed output of both pulse channels | signal |
| 2 | AD2 | Triangle, noise and DPCM audio output | signal |
| 3 | /RST | Reset, active low | signal |
| 4 | A0 | Address bit 0 | data |
| 5 | A1 | Address bit 1 | data |
| 6 | A2 | Address bit 2 | data |
| 7 | A3 | Address bit 3 | data |
| 8 | A4 | Address bit 4 | data |
| 9 | A5 | Address bit 5 | data |
| 10 | A6 | Address bit 6 | data |
| 11 | A7 | Address bit 7 | data |
| 12 | A8 | Address bit 8 | data |
| 13 | A9 | Address bit 9 | data |
| 14 | A10 | Address bit 10 | data |
| 15 | A11 | Address bit 11 | data |
| 16 | A12 | Address bit 12 | data |
| 17 | A13 | Address bit 13 | data |
| 18 | A14 | Address bit 14 | data |
| 19 | A15 | Address bit 15 | data |
| 20 | GND | Ground | ground |
| 21 | D7 | Data bit 7 | data |
| 22 | D6 | Data bit 6 | data |
| 23 | D5 | Data bit 5 | data |
| 24 | D4 | Data bit 4 | data |
| 25 | D3 | Data bit 3 | data |
| 26 | D2 | Data bit 2 | data |
| 27 | D1 | Data bit 1 | data |
| 28 | D0 | Data bit 0 | data |
| 29 | CLK | System clock | signal |
| 30 | /RDY | CPU wait input, active low | signal |
| 31 | M2 | Memory timing output | signal |
| 32 | /IRQ | Interrupt request, active low | signal |
| 33 | /NMI | Non-maskable interrupt | signal |
| 34 | R/W | Read high, write low | signal |
| 35 | /OE2 | Read enable for controller port 2 | signal |
| 36 | /OE1 | Read enable for controller port 1 | signal |
| 37 | OUT2 | Output bit 2 latched at $4016 | data |
| 38 | OUT1 | Output bit 1 latched at $4016 | data |
| 39 | OUT0 | Controller strobe from bit 0 of $4016 | data |
| 40 | VCC | Positive supply | power |

## Key data

- type — CPU and audio processor
- interface — NES · Famicom
