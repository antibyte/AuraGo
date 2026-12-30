# Ferranti ULA 5C102 / 6C001 / 6C011

The 16K and 48K Spectrum share video RAM between the Z80 and the ULA. A read at port FE samples five keyboard lines and the tape input.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. Check the board issue and its timing modifications before swapping ULAs. The 6C011E-3 has NTSC timing. The 128K uses a different 48-contact device.

## Evidence

Checked 2026-12-30. Sinclair Wiki, ZX Spectrum ULA, 5C and 6C pinouts. Spectrum for Everyone, ZX Spectrum ULA Types.

- <https://sinclair.wiki.zxnet.co.uk/wiki/ZX_Spectrum_ULA>
- <https://www.spectrumforeveryone.com/technical/zx-spectrum-ula-types/>
- <https://sinclair.wiki.zxnet.co.uk/wiki/NTSC_Spectrum>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | /CAS | DRAM column address strobe | signal |
| 2 | /WR | Write strobe, active low | signal |
| 3 | /RD | Read strobe, active low | signal |
| 4 | /WE | Write strobe, active low | signal |
| 5 | A0 | Address bit 0 | data |
| 6 | A1 | Address bit 1 | data |
| 7 | A2 | Address bit 2 | data |
| 8 | A3 | Address bit 3 | data |
| 9 | A4 | Address bit 4 | data |
| 10 | A5 | Address bit 5 | data |
| 11 | A6 | Address bit 6 | data |
| 12 | /INT | Interrupt request, active low | signal |
| 13 | VCC-Logic | Logic supply, +5 V | power |
| 14 | VCC-IO | I/O supply, +5 V | power |
| 15 | U | Blue difference signal | signal |
| 16 | V | Red difference signal | signal |
| 17 | Y | Luminance and sync | signal |
| 18 | D0 | Data bit 0 | data |
| 19 | KB0 | Keyboard matrix input 0 | io |
| 20 | KB1 | Keyboard matrix input 1 | io |
| 21 | D1 | Data bit 1 | data |
| 22 | D2 | Data bit 2 | data |
| 23 | KB2 | Keyboard matrix input 2 | io |
| 24 | KB3 | Keyboard matrix input 3 | io |
| 25 | D3 | Data bit 3 | data |
| 26 | KB4 | Keyboard matrix input 4 | io |
| 27 | D4 | Data bit 4 | data |
| 28 | SOUND | Loudspeaker and tape interface | io |
| 29 | D5 | Data bit 5 | data |
| 30 | D6 | Data bit 6 | data |
| 31 | D7 | Data bit 7 | data |
| 32 | CLOCK | Z80 clock output | signal |
| 33 | /IORQ | I/O request | signal |
| 34 | /ROMCS | Select ROM, active low | signal |
| 35 | /RAS | DRAM row address strobe | signal |
| 36 | A14 | Address bit 14 | data |
| 37 | A15 | Address bit 15 | data |
| 38 | /MREQ | Memory request | signal |
| 39 | OSC | Oscillator clock | signal |
| 40 | GND | Ground | ground |

## Key data

- type — Video and system logic
- interface — Z80 · DRAM · YUV
