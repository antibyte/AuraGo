# max6675_module — MAX6675 thermocouple module (5-pin header and terminal) / MAX6675-Thermoelement-Modul (5-polige Stiftleiste und Klemme)

Kind: cross-checked reproductions (two independent tutorial sites with pinout figures; Maxim's datasheet for the chip). No document of the board's original maker exists that I could find.
Pins: 7 (5 header pins and 2 terminal contacts); types: power 1, ground 1, data 2, signal 3

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| GND | GND | Ground | Masse | ground |
| VCC | VCC | Supply 3.0 to 5.5 V | Versorgung 3,0 bis 5,5 V | power |
| SCK | SCK | SPI clock input | SPI-Takteingang | data |
| CS | CS | Chip select, active low; low reads out, high starts a new conversion | Chipauswahl, aktiv low; low liest aus, high startet eine neue Wandlung | signal |
| SO | SO | Serial data output (MISO) | Serieller Datenausgang (MISO) | data |
| T+ | + | Thermocouple +, chromel lead of the type K thermocouple | Thermoelement +, Chromel-Leiter des Thermoelements Typ K | signal |
| T- | - | Thermocouple -, alumel lead of the type K thermocouple | Thermoelement -, Alumel-Leiter des Thermoelements Typ K | signal |

The board prints names and no numbers. The header "numbers" are the printed names; the terminal prints "+" and "-", written here as `T+` and `T-` after Maxim's pin names.

## View
Written for the board seen from the component side (MAX6675 facing you), header at the bottom edge: GND, VCC, SCK, CS, SO from left to right. The screw terminal lies at the opposite (top) edge: + at the left (the GND end of the board), - at the right. `drawn: plug`.

Basis:
- Last Minute Engineers, figure "MAX6675 Module Pinout": component side, header at the right edge with the callouts 1 GND, 2 VCC, 3 SCK, 4 CS, 5 SO from bottom to top, terminal at the left edge with 7 "-" at the top and 6 "+" at the bottom.
- Electropeak, pinout figure: the same view of the same board, GND, VIN, SCK, CS, SO from bottom to top, terminal "TH-" at the top and "TH+" at the bottom, silk "+" at the lower terminal contact.
Turned so that the header is at the bottom, GND is at the left and the + contact is at the top left.

The other view (mirror) is the solder side.

## Sources
1. Last Minute Engineers, MAX6675 thermocouple module tutorial, https://lastminuteengineers.com/max6675-thermocouple-arduino-tutorial/ with the figure https://lastminuteengineers.com/wp-content/uploads/arduino/MAX6675-Module-Pinout.png — pin list (VCC 3 V to 5.5 V; CS: low starts a read, high a new conversion; SO: serial data out), "+ is where you attach Chromel Lead", "- is where you attach Alumel Lead", chip range 0 to 1024 °C, supplied probe 0 to 80 °C. Text read, figure viewed. Accessed 2026-11-29.
2. Electropeak, "Interfacing MAX6675 K-Type Thermocouple Module with Arduino", https://electropeak.com/learn/interfacing-max6675-k-type-thermocouple-module-with-arduino/ with the figure https://electropeak.com/learn/wp-content/uploads/2020/12/MAX6675-K-Type-Thermocouple-Pinout.jpg — pin list (VCC 3 to 5.5 V, GND, SCK, CS, SO, TH-, TH+). Text read, figure viewed. Accessed 2026-11-29.
3. Maxim Integrated, MAX6675 datasheet (K-thermocouple-to-digital converter, 0°C to +1024°C), 19-2235, Rev 1, 3/02, copy at https://cdn-shop.adafruit.com/datasheets/MAX6675.pdf — pin description (T-: alumel lead; T+: chromel lead of type-K thermocouple; SO, CS, SCK), electrical characteristics (VCC 3.0 to 5.5 V; output high voltage VCC - 0.4 V), "Force CS low to output the first bit on the SO pin. A complete serial interface read requires 16 clock cycles." Text extracted. Accessed 2026-11-29.

Not opened: analog.com (timeouts earlier in the session).

## Cross-check
Both figures show the same seven connections in the same places. The supply range is the same in all three documents. The polarity of the terminal (+ chromel, - alumel) is stated by Last Minute Engineers and matches Maxim's T+ and T-. The wire colours of the thermocouple named by Last Minute Engineers (red, blue) belong to one probe and are not in the catalog.

## Choices
- `rows` with two rows: the header as the bottom row and the terminal as the top row, centred with `offset: 1.5` (its pitch is wider than the header's and is not drawn to scale). The doc and notes say that the rows are separate connectors at opposite edges.
- SCK and SO are `data`, CS is `signal`, the thermocouple inputs are `signal`.
- Not covered: MAX31855 and MAX31865 boards.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| GND | GND | ground | Last Minute Engineers figure, callout 1; Electropeak figure "GND" |
| VCC | VCC | power | Last Minute Engineers figure, callout 2; Electropeak figure "VIN" (list: VCC) |
| SCK | SCK | data | Last Minute Engineers figure, callout 3; Electropeak figure "SCK" |
| CS | CS | signal | Last Minute Engineers figure, callout 4; Electropeak figure "CS" |
| SO | SO | data | Last Minute Engineers figure, callout 5; Electropeak figure "SO" |
| T+ | + | signal | Last Minute Engineers figure, callout 6 "+"; Electropeak "TH+"; Maxim pin 3 |
| T- | - | signal | Last Minute Engineers figure, callout 7 "-"; Electropeak "TH-"; Maxim pin 2 |

UNVERIFIED: no document of the board's maker and no schematic of the board.
