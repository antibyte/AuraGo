# Intel 8216 / 8226

The 8216 and 8226 bridge separate input and output pins on one side to a bidirectional four-bit bus on the other. Two devices together cover the eight-bit data path of a typical 8080 system.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. The 8216 passes the data unchanged. The 8226 inverts it in both directions. Their pin numbers and control signals are identical.

## Evidence

Checked 2026-12-30. Intel 8216/8226 bus driver data sheet, pin configuration and logic diagrams. Vintage Intel Microchips, 8216 and 8226.

- <https://ftpmirror.your.org/pub/misc/bitsavers/pdf/intel/MCS80/98-153D__MCS-80_Users_Manual_Oct77.pdf#page=273>
- <https://deramp.com/downloads/mfe_archive/050-Component%20Specifications/Intel/Microprocessors%20and%20Support/8080%20Family/98-153B_Intel_8080_Microcomputer_Systems_Users_Manual_197509.pdf#page=233>
- <https://www.cpushack.com/wp-content/uploads/2018/06/VintageIntelMicrochipsRev4.pdf#page=1100>
- <https://www.cpushack.com/wp-content/uploads/2018/06/VintageIntelMicrochipsRev4.pdf#page=1116>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | /CS | Chip select, active low | signal |
| 2 | DO0 | Data output 0 | data |
| 3 | DB0 | Bidirectional bus bit 0 | data |
| 4 | DI0 | Data input 0 | data |
| 5 | DO1 | Data output 1 | data |
| 6 | DB1 | Bidirectional bus bit 1 | data |
| 7 | DI1 | Data input 1 | data |
| 8 | GND | Ground | ground |
| 9 | DI2 | Data input 2 | data |
| 10 | DB2 | Bidirectional bus bit 2 | data |
| 11 | DO2 | Data output 2 | data |
| 12 | DI3 | Data input 3 | data |
| 13 | DB3 | Bidirectional bus bit 3 | data |
| 14 | DO3 | Data output 3 | data |
| 15 | /DIEN | Data direction control | signal |
| 16 | VCC | Positive supply | power |

## Key data

- type — Four-bit bidirectional bus driver
- interface — MCS-80 · S-100
