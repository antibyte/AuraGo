# Atari TIA C010444 / C011903

The 2600 builds each scanline as the 6507 writes to the TIA. Luminance, colour, sync and sound leave the chip separately. Six inputs read paddles and trigger buttons.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. This is the NTSC version. It has two audio pads. The PAL TIA routes the audio mix to a single pad and changes the video signals.

## Evidence

Checked 2026-12-30. Atari 2600A schematic, A201. Atari 7800 C025231-001, U8. Atari Compendium, TIA pinouts.

- <https://www.valoroso.it/file-share/documenti-manuali/Atari-2600-service-manual.pdf#page=158>
- <https://retrotechwiki.com/images/a/ab/Atari_7800_Schematic_Diagram_C025231-001.pdf#page=1>
- <https://www.ataricompendium.com/faq/vcs_tia/vcs_tia.html>
- <https://oldcrap.org/document/atari-console-7800-schematics-pal/>
- <https://www.atariage.com/7800/archives/schematics_ntsc/>
- <https://videogameperfection.com/support-files/Atari%20Video%20Encoder%20Module%202600VECr52_rel8%20%282%29.pdf#page=5>
- <https://github.com/youenchene/atari-2600-mod-secam>

## Pin-compatible positions

- C010444 — DIP-40
- C011903 — DIP-40. The 7800 PAL schematic shows 4.43 MHz into pin 8 and the 90 kHz output at pin 12. LUM2, LUM1 and LUM0 are on pins 6, 5 and 7. Both voices are mixed on pin 13.

## C010444

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | VSS | Ground | ground |
| 2 | /SYNC | Composite synchronisation | signal |
| 3 | RDY | Ready for data transfer | signal |
| 4 | φ0 | Processor clock output | signal |
| 5 | LUM1 | Luminance bit 1 | signal |
| 6 | /BLK | Video blanking output | signal |
| 7 | LUM2 | Luminance bit 2 | signal |
| 8 | LUM0 | Luminance bit 0 | signal |
| 9 | COL | Chrominance output | signal |
| 10 | DEL | Delay line control voltage | signal |
| 11 | OSC | Oscillator clock | signal |
| 12 | AUD1 | Audio output 1 | signal |
| 13 | AUD0 | Audio output 0 | signal |
| 14 | D0 | Data bit 0 | data |
| 15 | D1 | Data bit 1 | data |
| 16 | D2 | Data bit 2 | data |
| 17 | D3 | Data bit 3 | data |
| 18 | D4 | Data bit 4 | data |
| 19 | D5 | Data bit 5 | data |
| 20 | VCC | Positive supply | power |
| 21 | /CS3 | Chip select 3, active low | signal |
| 22 | CS2 | Chip select, active high | signal |
| 23 | CS1 | Chip select, active high | signal |
| 24 | /CS0 | Chip select, active low | signal |
| 25 | R/W | Read high, write low | signal |
| 26 | φ2 | Clock from the CPU | signal |
| 27 | A5 | Address bit 5 | data |
| 28 | A4 | Address bit 4 | data |
| 29 | A3 | Address bit 3 | data |
| 30 | A2 | Address bit 2 | data |
| 31 | A1 | Address bit 1 | data |
| 32 | A0 | Address bit 0 | data |
| 33 | D6 | Data bit 6 | data |
| 34 | D7 | Data bit 7 | data |
| 35 | I5 | Trigger input 5 | io |
| 36 | I4 | Trigger input 4 | io |
| 37 | I3 | Paddle input 3 | io |
| 38 | I2 | Paddle input 2 | io |
| 39 | I1 | Paddle input 1 | io |
| 40 | I0 | Paddle input 0 | io |

## C011903

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | VSS | Ground | ground |
| 2 | /SYNC | Composite synchronisation | signal |
| 3 | RDY | Ready for data transfer | signal |
| 4 | φ0 | Processor clock output | signal |
| 5 | LUM1 | Luminance bit 1 | signal |
| 6 | LUM2 | Luminance bit 2 | signal |
| 7 | LUM0 | Luminance bit 0 | signal |
| 8 | PAL-I | PAL timing input | signal |
| 9 | COL | Chrominance output | signal |
| 10 | DEL | Delay line control voltage | signal |
| 11 | OSC | Oscillator clock | signal |
| 12 | PAL-S | PAL switching signal | signal |
| 13 | AUD | Mixed audio output | signal |
| 14 | D0 | Data bit 0 | data |
| 15 | D1 | Data bit 1 | data |
| 16 | D2 | Data bit 2 | data |
| 17 | D3 | Data bit 3 | data |
| 18 | D4 | Data bit 4 | data |
| 19 | D5 | Data bit 5 | data |
| 20 | VCC | Positive supply | power |
| 21 | /CS3 | Chip select 3, active low | signal |
| 22 | CS2 | Chip select, active high | signal |
| 23 | CS1 | Chip select, active high | signal |
| 24 | /CS0 | Chip select, active low | signal |
| 25 | R/W | Read high, write low | signal |
| 26 | φ2 | Clock from the CPU | signal |
| 27 | A5 | Address bit 5 | data |
| 28 | A4 | Address bit 4 | data |
| 29 | A3 | Address bit 3 | data |
| 30 | A2 | Address bit 2 | data |
| 31 | A1 | Address bit 1 | data |
| 32 | A0 | Address bit 0 | data |
| 33 | D6 | Data bit 6 | data |
| 34 | D7 | Data bit 7 | data |
| 35 | I5 | Trigger input 5 | io |
| 36 | I4 | Trigger input 4 | io |
| 37 | I3 | Paddle input 3 | io |
| 38 | I2 | Paddle input 2 | io |
| 39 | I1 | Paddle input 1 | io |
| 40 | I0 | Paddle input 0 | io |

## Key data

- type — Television interface and audio
- interface — Atari 2600 · 6507
