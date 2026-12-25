# adafruit_tca9548a — Adafruit TCA9548A

Bus switch with two parallel rows of twelve pins. Top view, VIN at the upper left. Both rows read downwards.

Component side. Rows follow the header positions in the top view. SDA and SCL go to the controller. Channels 2 to 7 run up the right edge.

Board width 17.78 mm. Local contact numbers follow the stated reading order, independent of pad numbers in the CAD footprint. Headers checked against JP3, JP1.

## References

- [Adafruit TCA9548A, EAGLE board layout and signal assignments](https://github.com/adafruit/Adafruit-TCA9548A-I2C-Multiplexer-PCB/blob/master/Adafruit%20TCA9548A.brd)

## Contacts

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | VIN | Supply input | Versorgungseingang | power |
| 2 | GND | Ground | Masse | ground |
| 3 | SDA | I²C serial data | I²C-Daten | data |
| 4 | SCL | I²C serial clock | I²C-Takt | signal |
| 5 | RST# | Reset input, active low | Reset-Eingang, aktiv bei Low | signal |
| 6 | A0 | Bit 0 of word A | Bit 0 des Wortes A | signal |
| 7 | A1 | Bit 1 of word A | Bit 1 des Wortes A | signal |
| 8 | A2 | Bit 2 of word A | Bit 2 des Wortes A | signal |
| 9 | SD0 | I²C data on channel 0 | I²C-Daten auf Kanal 0 | data |
| 10 | SC0 | I²C clock on channel 0 | I²C-Takt auf Kanal 0 | signal |
| 11 | SD1 | I²C data on channel 1 | I²C-Daten auf Kanal 1 | data |
| 12 | SC1 | I²C clock on channel 1 | I²C-Takt auf Kanal 1 | signal |
| 13 | SC7 | I²C clock on channel 7 | I²C-Takt auf Kanal 7 | signal |
| 14 | SD7 | I²C data on channel 7 | I²C-Daten auf Kanal 7 | data |
| 15 | SC6 | I²C clock on channel 6 | I²C-Takt auf Kanal 6 | signal |
| 16 | SD6 | I²C data on channel 6 | I²C-Daten auf Kanal 6 | data |
| 17 | SC5 | I²C clock on channel 5 | I²C-Takt auf Kanal 5 | signal |
| 18 | SD5 | I²C data on channel 5 | I²C-Daten auf Kanal 5 | data |
| 19 | SC4 | I²C clock on channel 4 | I²C-Takt auf Kanal 4 | signal |
| 20 | SD4 | I²C data on channel 4 | I²C-Daten auf Kanal 4 | data |
| 21 | SC3 | I²C clock on channel 3 | I²C-Takt auf Kanal 3 | signal |
| 22 | SD3 | I²C data on channel 3 | I²C-Daten auf Kanal 3 | data |
| 23 | SC2 | I²C clock on channel 2 | I²C-Takt auf Kanal 2 | signal |
| 24 | SD2 | I²C data on channel 2 | I²C-Daten auf Kanal 2 | data |

## Key data

- type — 8-channel multiplexer
- interface — I²C
