# Ferranti ULA 2C158E / 2C184E / 2C210E

The ZX81 uses the ULA to fetch character patterns and turn them into a TV signal. It also clocks the Z80 and scans the keyboard.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. The primed address lines go to the character generator path. Video and tape output share one line. The ZX80 uses discrete logic here.

## Evidence

Checked 2026-12-30. Sinclair ZX81, issue 1 circuit diagram, IC1. Ferranti 2C184 and 2C210 logic drawings. Tynemouth Software and Retro Repairs, early ULA versions.

- <https://www.spectrumforeveryone.com/wp-content/uploads/2023/11/ZX81_Issue_1_-Layout.pdf#page=1>
- <https://retrotechwiki.com/Sinclair_ZX81_ULA>
- <https://oldcomputer.info/8bit/zx81/ULA/ula.htm>
- <https://retrorepairsandrefurbs.com/2021/07/05/sinclair-zx81-restoration/>
- <https://blog.tynemouthsoftware.co.uk/2019/04/zx81-with-early-ula.html>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | A7′ | Character address bit 7 | data |
| 2 | A8′ | Character address bit 8 | data |
| 3 | A2′ | Character address bit 2 | data |
| 4 | A1′ | Character address bit 1 | data |
| 5 | A0′ | Character address bit 0 | data |
| 6 | /RD | Read strobe, active low | signal |
| 7 | /IORQ | I/O request | signal |
| 8 | /WR | Write strobe, active low | signal |
| 9 | /MREQ | Memory request | signal |
| 10 | /M1 | First machine cycle | signal |
| 11 | A14 | Address bit 14 | data |
| 12 | /RAMCS | Select RAM, active low | signal |
| 13 | /ROMCS | Select ROM, active low | signal |
| 14 | /CLKCPU | Inverted processor clock | signal |
| 15 | /NMI | Non-maskable interrupt | signal |
| 16 | TV/TAPE | Video and tape output | signal |
| 17 | /HALT | Processor halt, active low | signal |
| 18 | A15 | Address bit 15 | data |
| 19 | D7 | Data bit 7 | data |
| 20 | TAPE-IN | Tape input | signal |
| 21 | D6 | Data bit 6 | data |
| 22 | US/UK | Television timing select | signal |
| 23 | D5 | Data bit 5 | data |
| 24 | D4 | Data bit 4 | data |
| 25 | KB4 | Keyboard matrix input 4 | io |
| 26 | D3 | Data bit 3 | data |
| 27 | KB3 | Keyboard matrix input 3 | io |
| 28 | D2 | Data bit 2 | data |
| 29 | KB2 | Keyboard matrix input 2 | io |
| 30 | D1 | Data bit 1 | data |
| 31 | KB1 | Keyboard matrix input 1 | io |
| 32 | D0 | Data bit 0 | data |
| 33 | KB0 | Keyboard matrix input 0 | io |
| 34 | GND | Ground | ground |
| 35 | OSC | Oscillator clock | signal |
| 36 | A3′ | Character address bit 3 | data |
| 37 | A4′ | Character address bit 4 | data |
| 38 | A5′ | Character address bit 5 | data |
| 39 | A6′ | Character address bit 6 | data |
| 40 | VCC | Positive supply | power |

## Key data

- type — Video and system logic
- interface — Z80 · TV · Tape
