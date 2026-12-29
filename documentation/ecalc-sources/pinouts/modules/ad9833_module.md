# AD9833 · DDS / PGA module

Green breakout with a six-pin control strip and two pairs of output pads. Orient the SMA end up.

Component side, oriented as described. CS addresses the digital potentiometer and FSY selects the DDS. The PGA pad provides the adjusted output. VOUT is the direct signal.

## Evidence

TronicsBench, AD9833 breakout module schematic and connector table · Analog Devices AD9833

- <https://www.best-microcontroller-projects.com/ad9833.html>
- <https://media.digikey.com/pdf/Data%20Sheets/Analog%20Devices%20PDFs/AD9833.pdf>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | CS | Digital potentiometer chip select | signal |
| 2 | DAT | SPI data to peripheral | data |
| 3 | CLK | SPI clock | signal |
| 4 | FSY | Serial frame select for AD9833 | signal |
| 5 | GND | Ground | ground |
| 6 | VCC | Positive supply | power |
| A1 | GND | Ground | ground |
| A2 | PGA | Amplifier output | signal |
| A3 | VOUT | Waveform output | signal |
| A4 | GND | Ground | ground |

## Key data

- type — AD9833 / MCP41010 / AD8051
- interface — SPI · 25 MHz
