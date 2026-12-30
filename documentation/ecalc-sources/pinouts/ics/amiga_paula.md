# Amiga Paula 8364

Paula mixes four sample channels into two analogue outputs and handles the floppy data stream, the serial port, paddle inputs and interrupt priority.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. AUDA is the left channel and AUDB is the right channel. Follow the analogue return separately from the digital ground when tracing audio faults.

## Evidence

Checked 2026-12-30. Commodore A500 Service Manual, Paula. A500 rev. 6, A600 and A1200 schematics, U3.

- <https://amiga.net.au/files/Tech_Amiga/Commodore_Amiga500_Service_Kursus_%28da%29.pdf#page=25>
- <https://amigawiki.org/dnl/schematics/A500_R6.pdf#page=5>
- <https://amiga.net.au/files/Tech_Amiga/Commodore_Amiga_Computer_Model_1000_Assembly_and_Component_Level_Repair.pdf#page=40>
- <https://www.amigawiki.de/doku.php?id=de%3Aparts%3Apaula>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | D8 | Data bit 8 | data |
| 2 | D7 | Data bit 7 | data |
| 3 | D6 | Data bit 6 | data |
| 4 | D5 | Data bit 5 | data |
| 5 | D4 | Data bit 4 | data |
| 6 | D3 | Data bit 3 | data |
| 7 | D2 | Data bit 2 | data |
| 8 | VSS | Ground | ground |
| 9 | D1 | Data bit 1 | data |
| 10 | D0 | Data bit 0 | data |
| 11 | /RES | Reset, active low | signal |
| 12 | DMAL | DMA requests from Paula | signal |
| 13 | /IPL0 | Interrupt priority bit 0 | signal |
| 14 | /IPL1 | Interrupt priority bit 1 | signal |
| 15 | /IPL2 | Interrupt priority bit 2 | signal |
| 16 | /INT2 | Level 2 interrupt | signal |
| 17 | /INT3 | Level 3 interrupt | signal |
| 18 | /INT6 | Level 6 interrupt | signal |
| 19 | RGA8 | Custom register address bit 8 | data |
| 20 | RGA7 | Custom register address bit 7 | data |
| 21 | RGA6 | Custom register address bit 6 | data |
| 22 | RGA5 | Custom register address bit 5 | data |
| 23 | RGA4 | Custom register address bit 4 | data |
| 24 | RGA3 | Custom register address bit 3 | data |
| 25 | RGA2 | Custom register address bit 2 | data |
| 26 | RGA1 | Custom register address bit 1 | data |
| 27 | VCC | Positive supply | power |
| 28 | CCK | Colour clock | signal |
| 29 | CCKQ | Quadrature colour clock | signal |
| 30 | AUDB | Right analogue audio output | signal |
| 31 | AUDA | Left analogue audio output | signal |
| 32 | P0X | Controller 0 potentiometer X | io |
| 33 | P0Y | Controller 0 potentiometer Y | io |
| 34 | AGND | Analogue ground | ground |
| 35 | P1X | Controller 1 potentiometer X | io |
| 36 | P1Y | Controller 1 potentiometer Y | io |
| 37 | /DKRD | Disk read data | data |
| 38 | /DKWD | Disk write data | data |
| 39 | DKWE | Disk write enable | signal |
| 40 | TXD | Serial transmit data | data |
| 41 | RXD | Serial receive data | data |
| 42 | D15 | Data bit 15 | data |
| 43 | D14 | Data bit 14 | data |
| 44 | D13 | Data bit 13 | data |
| 45 | D12 | Data bit 12 | data |
| 46 | D11 | Data bit 11 | data |
| 47 | D10 | Data bit 10 | data |
| 48 | D9 | Data bit 9 | data |

## Key data

- type — Audio and I/O controller
- interface — Amiga · PCM · UART · Disk
