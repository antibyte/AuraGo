# u-blox NEO-M8N

Shielded NEO-M8N receiver module. In the manufacturer top view pad 1 is at the lower right.

Component side, oriented as described. D_SEL high or open enables UART and DDC. Pull it low to use SPI on 18–21. This is the bare module without a carrier board.

## Evidence

u-blox NEO-M8, UBX-15031086, section 2.1, NEO-M8N column

- <https://content.u-blox.com/sites/default/files/NEO-M8-FW3_DataSheet_UBX-15031086.pdf>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | SAFEBOOT_N | Service mode, leave open | nc |
| 2 | D_SEL | Select UART and DDC or SPI | signal |
| 3 | TIMEPULSE | Precision time pulse | signal |
| 4 | EXTINT | External interrupt input | signal |
| 5 | USB_DM | USB negative data line | data |
| 6 | USB_DP | USB positive data line | data |
| 7 | VDD_USB | USB interface supply | power |
| 8 | RESET_N | Reset, active low | signal |
| 9 | VCC_RF | RF section supply output | power |
| 10 | GND | Ground | ground |
| 11 | RF_IN | Radio frequency input | signal |
| 12 | GND | Ground | ground |
| 13 | GND | Ground | ground |
| 14 | LNA_EN | Antenna amplifier enable | signal |
| 15 | RSVD | Reserved | nc |
| 16 | RSVD | Reserved | nc |
| 17 | RSVD | Reserved | nc |
| 18 | SDA/CS | DDC data or SPI chip select | signal |
| 19 | SCL/SCK | DDC or SPI clock | signal |
| 20 | TXD/MISO | UART transmit or SPI data output | data |
| 21 | RXD/MOSI | UART receive or SPI data input | data |
| 22 | V_BCKP | Backup supply for retained data and clock | power |
| 23 | VCC | Positive supply | power |
| 24 | GND | Ground | ground |

## Key data

- type — LCC-24 · 12.2 × 16 mm
- interface — GNSS · UART / DDC / SPI / USB
