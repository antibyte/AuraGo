# ina219_module — INA219 current sensor module (6-pin header and screw terminal) / INA219-Stromsensor-Modul (6-polige Stiftleiste und Schraubklemme)

Kind: cross-checked reproductions (two independent tutorial sites with pictures of the boards; TI's datasheet for the chip). The clone boards have no maker document.
Pins: 8 (6 header pins and 2 terminal contacts); types: power 5, ground 1, data 2

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| VCC | Vcc | Supply 3 to 5.5 V | Versorgung 3 bis 5,5 V | power |
| GND | Gnd | Ground; also the reference of the bus voltage measurement | Masse; zugleich Bezug der Busspannungsmessung | ground |
| SCL | Scl | I2C clock | I2C-Takt | data |
| SDA | Sda | I2C data | I2C-Daten | data |
| VIN- | Vin- | Load side of the shunt (IN-), 0 to 26 V; the bus voltage is measured here | Lastseite des Shunts (IN-), 0 bis 26 V; hier wird die Busspannung gemessen | power |
| VIN+ | Vin+ | Source side of the shunt (IN+), 0 to 26 V | Quellenseite des Shunts (IN+), 0 bis 26 V | power |
| T.VIN- | Vin- | Screw terminal: load side of the shunt, same line as the pin Vin- | Schraubklemme: Lastseite des Shunts, dieselbe Leitung wie der Stift Vin- | power |
| T.VIN+ | Vin+ | Screw terminal: source side of the shunt, same line as the pin Vin+ | Schraubklemme: Quellenseite des Shunts, dieselbe Leitung wie der Stift Vin+ | power |

The board prints names and no numbers. The pin "numbers" are the printed names in capitals; the two terminal contacts repeat two names, so they carry the prefix `T.`, which is not printed on the board.

## View
Written for the board seen from the component side (shunt "R100" and chip facing you), header at the bottom edge: Vcc, Gnd, Scl, Sda, Vin-, Vin+ from left to right. The screw terminal lies at the opposite (top) edge: Vin- at the left, Vin+ at the right. `drawn: plug`.

Basis:
- Wolles Elektronikkiste, photo of two modules on a breadboard: the blue board ("INA219 DC Current Sensor") and the purple board ("INA219 GY-219"), both with the header at the bottom and the silk Vcc, Gnd, Scl, Sda, Vin-, Vin+ from left to right, the screw terminal at the top with the silk Vin- at its left and Vin+ at its right.
- Electropeak, figure "INA219 Pinout": the blue board with the header at the right edge, from bottom to top Vcc, Gnd, Scl, Sda, Vin-, Vin+, and the terminal at the left edge with Vin+ above Vin-. Turned so that the header is at the bottom, this is the same arrangement.

The other view (mirror) is the solder side: Vin+ ... Vcc in the header row, Vin+ left and Vin- right at the terminal.

## Sources
1. Wolles Elektronikkiste (Wolfgang Ewald), "INA219 Current and Power Sensor", https://wolles-elektronikkiste.de/en/ina219-current-and-power-sensor with the photo https://wolles-elektronikkiste.de/wp-content/uploads/2020/06/INA219_Module-1024x430.jpg — technical data (supply 3 to 5.5 V, bus voltage 0 to 26 V, 3.2 A with the 0.1 Ω shunt "R100"), addresses 0x40 (A0, A1 open), 0x41, 0x44, 0x45, high-side placement, common GND, "It doesn't matter if you use the terminals or the pins for VIN+ and VIN-". Text read (first 100000 characters), photo viewed. Accessed 2026-11-29.
2. Electropeak, "Interfacing INA219 Current Sensor Module with Arduino", https://electropeak.com/learn/interfacing-ina219-current-sensor-module-with-arduino/ with the figure https://electropeak.com/learn/wp-content/uploads/2021/02/INA219-Pinout.jpg — pin list (VCC module power supply, GND, SDA, SCL, Vin- "Load terminal pin", Vin+ "Source terminal pin"), maximum 26 V and 3.2 A. Text read, figure viewed. Accessed 2026-11-29.
3. Texas Instruments, INA219 datasheet, SBOS448G, August 2008, revised December 2015, https://www.ti.com/lit/ds/symlink/ina219.pdf — features (bus 0 to 26 V, single 3 to 5.5 V supply), pin functions (IN+ positive side of the shunt; IN- negative side, "Bus voltage is measured from this pin to ground"), absolute maximum (inputs -0.3 to 26 V), table 1 (A1 = GND, A0 = GND: 1000000; A0 = VS+: 1000001). Text extracted. Accessed 2026-11-29.

Not opened: Last Minute Engineers and components101 have no page at the guessed addresses (HTTP 404); az-delivery.de (host not resolved). The Adafruit guide was fetched by accident (a copy under another name) and is not used, because Adafruit's board is a different product.

## Cross-check
Both sites show the same header order and the same terminal assignment on the blue board; Wolles Elektronikkiste shows the purple GY-219 with the same order. Limits and supply agree between Wolles Elektronikkiste and TI. The role of Vin+ (source) and Vin- (load) is stated by Electropeak and follows from TI's pin functions.

## Choices
- `rows` with two rows: the header as the bottom row and the 2-pole terminal as the top row, centred with `offset: 2` (its pitch is wider than the header's and is not drawn to scale). The doc and notes say that the rows are separate connectors at opposite edges.
- Vin+ and Vin- are `power`: they carry the measured supply rail of up to 26 V and the full load current.
- Not covered: Adafruit's original board, DFRobot's Gravity wattmeter and boards with other shunts.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| VCC | Vcc | power | Wolles Elektronikkiste photo, leftmost header pin; Electropeak figure "VCC" |
| SCL | Scl | data | Wolles Elektronikkiste photo, third pin; Electropeak figure "SCL" |
| SDA | Sda | data | Wolles Elektronikkiste photo, fourth pin; Electropeak figure "SDA" |
| VIN- | Vin- | power | Wolles Elektronikkiste photo, fifth pin; Electropeak "Vin-: Load terminal pin" |
| VIN+ | Vin+ | power | Wolles Elektronikkiste photo, sixth pin; Electropeak "Vin+: Source terminal pin" |
| T.VIN- | Vin- | power | Wolles Elektronikkiste photo, terminal, left; Electropeak figure, terminal "Vin-" |
| T.VIN+ | Vin+ | power | Wolles Elektronikkiste photo, terminal, right; Electropeak figure, terminal "Vin+" |

UNVERIFIED: no maker document for the clone boards. The pull-ups on SCL and SDA and the exact address of each solder-bridge combination beyond 0x40 and 0x41 were not confirmed on the board.
