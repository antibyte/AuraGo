# hx711_module — HX711 load cell amplifier module / HX711-Wägezellenverstärker-Modul

Kind: cross-checked reproductions (two independent vendor documents for the two connectors; Avia's datasheet for the chip). No document of the board's original maker exists that I could find.
Pins: 10 (4-pin controller header and 6 load cell pads); types: power 2, ground 2, data 2, signal 4

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| VCC | VCC | Supply 2.6 to 5.5 V | Versorgung 2,6 bis 5,5 V | power |
| SCK | SCK | Serial clock input (PD_SCK); held high = power down | Serieller Takteingang (PD_SCK); dauerhaft high = Abschaltung | data |
| DT | DT | Serial data output (DOUT); low when a value is ready | Serieller Datenausgang (DOUT); low, wenn ein Wert bereitsteht | data |
| GND | GND | Ground | Masse | ground |
| E+ | E+ | Excitation +: supply of the load cell from the chip's analog regulator | Speisung +: Versorgung der Wägezelle aus dem Analogregler des Chips | power |
| E- | E- | Excitation -: ground side of the load cell supply | Speisung -: Masseseite der Wägezellenversorgung | ground |
| A- | A- | Channel A negative input (gain 128 or 64) | Kanal A, negativer Eingang (Verstärkung 128 oder 64) | signal |
| A+ | A+ | Channel A positive input (gain 128 or 64) | Kanal A, positiver Eingang (Verstärkung 128 oder 64) | signal |
| B- | B- | Channel B negative input (gain 32) | Kanal B, negativer Eingang (Verstärkung 32) | signal |
| B+ | B+ | Channel B positive input (gain 32) | Kanal B, positiver Eingang (Verstärkung 32) | signal |

The board prints names and no numbers; the pin "numbers" are the printed names.

## View
Written for the board seen from the component side (HX711 facing you), 4-pin controller header at the bottom edge: VCC, SCK, DT, GND from left to right. The six load cell pads lie at the opposite (top) edge: B+, B-, A+, A-, E-, E+ from left to right, so GND and E+ are at the same end of the board. `drawn: plug`.

Basis:
- Handson Technology, figure 1: component side, J1 at the left edge from top to bottom E+, E-, A-, A+, B-, B+, JP2 at the right edge from top to bottom GND, DT, SCK, VCC; GND is level with E-, VCC with B-. Turned so that JP2 is at the bottom, VCC is at the left and the top row reads B+ ... E+.
- Joy-IT manual, product photo: component side, header "P1" with the silk GND, DT, SCK, VCC along one edge and "P2" with E+, E-, A-, A+, B-, B+ along the opposite edge, GND and E+ at the same end. The same arrangement.

The other view (mirror) is the solder side.

## Sources
1. Handson Technology, "HX711 Weighing Sensors ADC Module", user guide, SKU SSR-1002, https://www.handsontec.com/dataspecs/module/HX711.pdf — description (supply 2.6 to 5.5 V, gains 32, 64, 128, 10 or 80 SPS), table "E+ Red, E- Black, A+ Green, A- White, B- unused, B+ unused", figure 1 and table "GND to GND, DT to D3, SCK to D2, VCC to 5V". Text extracted, figure viewed. Accessed 2026-11-29.
2. Joy-IT (SIMAC Electronics GmbH), "SEN-HX711" manual of 2025-02-05, https://joy-it.net/files/files/Produkte/SEN-HX711-01/SEN-HX711_Manual_2025-02-05.pdf, and product page https://joy-it.net/en/products/SEN-HX711-01 — product photo with the silk of both connectors, wiring table (VCC to 5 V, GND, SCK to pin 3, DT to pin 2; E+ red, E- black, A- green, A+ white), supply voltage 2.6 to 5.25 V. Text extracted (the table columns are shifted by one line in the extracted text), photo viewed. Accessed 2026-11-29.
3. Avia Semiconductor, HX711 datasheet, copy at https://cdn.sparkfun.com/datasheets/Sensors/ForceFlex/hx711_english.pdf — features (channel A gain 128 or 64, channel B gain 32, on-chip regulator for load cell and analog supply, 10 or 80 SPS, supply 2.6 to 5.5 V), pin description (PD_SCK: power down control, high active, and serial clock input; DOUT: serial data output; RATE; INA+, INA-, INB+, INB-), "When DOUT goes to low, it indicates data is ready for retrieval". Text extracted. Accessed 2026-11-29.

Not used: the GroundStudio HX711 module datasheet (fetched; it is a different board with its own layout).

## Cross-check
Handson's figure and Joy-IT's photo agree on both connectors and on their relative position. The wire colours of the load cell differ: Handson's table gives A+ green and A- white, Joy-IT's table (and Handson's own figure) A- green and A+ white; red at E+ and black at E- agree. The catalog sets no `wire` and says so in the notes.

## Choices
- `rows` with two rows: the controller header as the bottom row with one empty position at each end, the six load cell pads as the top row, because Handson's figure shows the header level with the pads 2 to 5. The doc and notes say that the rows are separate connectors at opposite edges.
- DT and SCK are `data` (a serial interface), the bridge inputs `signal`, E+ `power` and E- `ground` (the supply of the bridge).
- The logic level of DT was not verified on a schematic of the board, and the note says so.
- Not covered: SparkFun's and Adafruit's HX711 boards, the GroundStudio board, the solder pad for the data rate.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| VCC | VCC | power | Handson figure 1, JP2 fourth pad, wired to 5V; Joy-IT photo, P1 "VCC" |
| SCK | SCK | data | Handson figure 1 and table "SCK – D2"; Joy-IT photo and table; Avia pin 11 PD_SCK |
| DT | DT | data | Handson figure 1 and table "DT – D3"; Joy-IT photo and table; Avia pin 12 DOUT |
| GND | GND | ground | Handson figure 1, JP2 first pad; Joy-IT photo, P1 "GND" |
| E+ | E+ | power | Handson figure 1, J1 first pad, red wire; Joy-IT photo, P2 "E+" |
| A- | A- | signal | Handson figure 1, J1 third pad; Joy-IT photo, P2 third pad; Avia pin 7 INA- |
| B+ | B+ | signal | Handson figure 1, J1 sixth pad; Joy-IT photo, P2 sixth pad; Avia pin 10 INB+ |

UNVERIFIED: no document of the board's maker and no schematic of the board. The level of DT on a 5 V supply, the offset between the two connectors on other clones and the wire colours of the load cell are not confirmed.
