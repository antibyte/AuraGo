# adafruit_mcp4725 — Adafruit MCP4725 STEMMA QT

A single analogue output on a header and screw terminal. Top view. Read the lower row first, then the upper row if fitted, each from left to right.

Component side. Rows follow the header positions in the top view. A0 selects the address. Both VOUT contacts share one output.

Board width 25.4 mm. Local contact numbers follow the stated reading order, independent of pad numbers in the CAD footprint. Headers checked against JP1, X1. The two STEMMA QT connectors duplicate the bus and are omitted from this header map.

## References

- [Adafruit MCP4725 STEMMA QT, EAGLE board layout and signal assignments](https://github.com/adafruit/Adafruit-MCP4725-PCB/blob/master/Adafruit%20MCP4725%20QT.brd)

## Contacts

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | VIN | Supply input | Versorgungseingang | power |
| 2 | GND | Ground | Masse | ground |
| 3 | SCL | I²C serial clock | I²C-Takt | signal |
| 4 | SDA | I²C serial data | I²C-Daten | data |
| 5 | A0 | Bit 0 of word A | Bit 0 des Wortes A | signal |
| 6 | VOUT | Analogue voltage output | Analoger Spannungsausgang | signal |
| 7 | GND | Ground | Masse | ground |
| 8 | VOUT | Analogue voltage output | Analoger Spannungsausgang | signal |

## Key data

- type — 12-bit DAC
- interface — I²C
