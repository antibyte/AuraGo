# Atari MARIA

MARIA reads lists of graphics objects by DMA and prepares each scanline in a line buffer. It controls the processor clock and can hand video back to TIA for 2600 software.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. This is the 7800 NTSC motherboard wiring. TIA and MARIA both have colour and luminance outputs. Identify U1 before probing the video signal.

## Evidence

Checked 2026-12-30. Atari 7800 schematic C025231-001, U1. Jindroush, MARIA signals and catalogue numbers.

- <https://retrotechwiki.com/images/a/ab/Atari_7800_Schematic_Diagram_C025231-001.pdf#page=1>
- <https://canadiangeek.net/?p=1442>
- <https://www.atariage.com/7800/archives/schematics_ntsc/>
- <https://www.atarimax.com/jindroush.atari.org/7800cmar.html>
- <https://oldcrap.org/document/atari-console-7800-schematics-pal/>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | VSS | Ground | ground |
| 2 | /NMI | Non-maskable interrupt | signal |
| 3 | OSC2 | Oscillator output | signal |
| 4 | OSC1 | Oscillator input | signal |
| 5 | MEN | MARIA enable, low selects 2600 mode | signal |
| 6 | φ2 | Clock from the CPU | signal |
| 7 | TIACLK | Clock for the TIA | signal |
| 8 | φ0 | Processor clock output | signal |
| 9 | DEL | Delay line control voltage | signal |
| 10 | /RAMCS2 | Select static RAM 2 | signal |
| 11 | A0 | Address bit 0 | data |
| 12 | A1 | Address bit 1 | data |
| 13 | A2 | Address bit 2 | data |
| 14 | A3 | Address bit 3 | data |
| 15 | A4 | Address bit 4 | data |
| 16 | A5 | Address bit 5 | data |
| 17 | A6 | Address bit 6 | data |
| 18 | A7 | Address bit 7 | data |
| 19 | A8 | Address bit 8 | data |
| 20 | A9 | Address bit 9 | data |
| 21 | A10 | Address bit 10 | data |
| 22 | A11 | Address bit 11 | data |
| 23 | /6532CS | Select 6532 RIOT | signal |
| 24 | /RAMCS1 | Select static RAM 1 | signal |
| 25 | VDD | Positive supply | power |
| 26 | /TIACS | Select TIA | signal |
| 27 | A12 | Address bit 12 | data |
| 28 | A13 | Address bit 13 | data |
| 29 | A14 | Address bit 14 | data |
| 30 | A15 | Address bit 15 | data |
| 31 | D7 | Data bit 7 | data |
| 32 | D6 | Data bit 6 | data |
| 33 | D5 | Data bit 5 | data |
| 34 | D4 | Data bit 4 | data |
| 35 | D3 | Data bit 3 | data |
| 36 | D2 | Data bit 2 | data |
| 37 | D1 | Data bit 1 | data |
| 38 | D0 | Data bit 0 | data |
| 39 | R/W | Read high, write low | signal |
| 40 | /HALT | Halt Sally during display DMA | signal |
| 41 | RDY | Ready for data transfer | signal |
| 42 | LUM0 | Luminance bit 0 | signal |
| 43 | COL | Chrominance output | signal |
| 44 | LUM3 | Luminance bit 3 | signal |
| 45 | LUM2 | Luminance bit 2 | signal |
| 46 | /BLK | Video blanking output | signal |
| 47 | LUM1 | Luminance bit 1 | signal |
| 48 | /SYNC | Composite synchronisation | signal |

## Key data

- type — Display list video processor
- interface — Atari 7800 · 6502C
