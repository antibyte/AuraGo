# Ensoniq 5503 DOC

The DOC plays waveforms with 32 time-multiplexed digital oscillators. Each one can select its own frequency, wavetable and output channel. The Apple IIGS uses this chip with dedicated sound RAM.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. A8/D0 through A15/D7 alternate between waveform addresses and host data. Pin 22 is labelled /WE on the Apple board. Pins 11–16 belong to the analog section.

## Evidence

Checked 2026-12-30. Apple IIGS 1 MB logic board, U12. R. Buchty, Inside SQ80, appendix C, fig. C.4.

- <https://storage.googleapis.com/apple2gs-downloads/library/Apple_IIgs_1MB_Schematic.pdf#page=8>
- <https://www.deepsonic.ch/deep/docs_manuals/ensoniq_sq-80_technical_description.pdf#page=109>
- <https://www.deepsonic.ch/deep/docs_manuals/ensoniq_sq-80_technical_description.pdf#page=110>
- <https://www.buchty.net/ensoniq/5503.html>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | CLK | System clock | signal |
| 2 | /RAS | DRAM row address strobe | signal |
| 3 | /CAS | DRAM column address strobe | signal |
| 4 | Q | Host bus clock phase | signal |
| 5 | E | Host bus clock phase | signal |
| 6 | CSTRB | Channel address strobe | signal |
| 7 | CA0 | Channel address bit 0 | data |
| 8 | CA1 | Channel address bit 1 | data |
| 9 | CA2 | Channel address bit 2 | data |
| 10 | CA3 | Channel address bit 3 | data |
| 11 | VVREF | Volume DAC reference | signal |
| 12 | VLFDBK | Volume stage feedback | signal |
| 13 | VOL- | Inverting volume output | signal |
| 14 | WVREF | Waveform DAC reference | signal |
| 15 | SIG+ | Positive audio signal | signal |
| 16 | SIG- | Negative audio signal | signal |
| 17 | A/D | Analog input to ADC | signal |
| 18 | /IRQ | Interrupt request, active low | signal |
| 19 | GND | Ground | ground |
| 20 | /RESET | Reset, active low | signal |
| 21 | /CS | Chip select, active low | signal |
| 22 | R/W | Read high, write low | signal |
| 23 | A15/D7 | Wave address 15 or host data 7 | data |
| 24 | A14/D6 | Wave address 14 or host data 6 | data |
| 25 | A13/D5 | Wave address 13 or host data 5 | data |
| 26 | A12/D4 | Wave address 12 or host data 4 | data |
| 27 | A11/D3 | Wave address 11 or host data 3 | data |
| 28 | A10/D2 | Wave address 10 or host data 2 | data |
| 29 | A9/D1 | Wave address 9 or host data 1 | data |
| 30 | A8/D0 | Wave address 8 or host data 0 | data |
| 31 | A7 | Address bit 7 | data |
| 32 | A6 | Address bit 6 | data |
| 33 | A5 | Address bit 5 | data |
| 34 | A4 | Address bit 4 | data |
| 35 | A3 | Address bit 3 | data |
| 36 | A2 | Address bit 2 | data |
| 37 | A1 | Address bit 1 | data |
| 38 | A0 | Address bit 0 | data |
| 39 | VCC | Positive supply | power |
| 40 | BS | Wave memory bank select | signal |

## Key data

- type — Wavetable sound processor
- interface — Apple IIGS · ESQ-1 · SQ-80
