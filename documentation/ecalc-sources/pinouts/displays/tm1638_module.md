# tm1638_module — TM1638 LED&KEY module (5-pin) / TM1638 LED&KEY module (5-polig)

Kind: vendor document of one module seller (Handson Technology, drawing, photograph and pin table) plus the chip maker's datasheet (Titan Micro TM1638 V2.2); no second independent module source for the pin order (UNVERIFIED)
Pins: 5; types: power 1, ground 1, signal 1, data 2

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| VCC | VCC | Supply, 5 V (Handson: 5 Vdc; TM1638: 4.5 to 5.5 V) | Versorgung, 5 V (Handson: 5 Vdc; TM1638: 4,5 bis 5,5 V) | power |
| GND | GND | Ground | Masse | ground |
| STB | STB | Strobe: chip select input of the three-wire interface | Strobe: Chip-Select-Eingang der Dreidraht-Schnittstelle | signal |
| CLK | CLK | Clock input | Takteingang | data |
| DIO | DIO | Data input and output (bidirectional); also used to read the keys | Dateneingang und -ausgang (bidirektional); dient auch zum Lesen der Tasten | data |

## View
Written for the module seen from the front (display facing you), board in landscape, header J1 at the left edge, pins from top to bottom VCC, GND, STB, CLK, DIO. `drawn: plug`. Basis: Handson TM1638 user guide page 2: the mechanical drawing and the photograph both show the silkscreen "VCC GND STB CLK DIO" beside the five pads of J1 at the left edge, from top to bottom (rendered and read; the pin table is listed in the same order).

## Sources
1. Handson Technology, "User Guide: TM1638 7 Segment Display Keypad & LED Module", SKU MDU1093: http://www.handsontec.com/dataspecs/display/TM1638.pdf — page 1 (8-digit 7-segment, 8 red 3 mm LEDs, 8 tactile switches, 5 V, TM1638, three-line serial CLK, STB, DIO, dimensions 76 x 50 mm), page 2 (mechanical drawing 76.34 x 50.07 mm, photograph, pin assignment VCC 5~Vdc, GND, STB chip select input, CLK clock input, DIO data input/output), page 3 (schematic and example). Pages rendered and read. Accessed 2026-12-03.
2. Titan Micro Electronics, "Special circuit for LED drive control TM1638", V2.2 (English; copy hosted in the repository maxint-rd/TM16xx): https://raw.githubusercontent.com/maxint-rd/TM16xx/master/documents/LED%20driver%20TM1638_V2.2_EN.pdf — page 1 (10 segments x 8 grids, keypad scanning 8 x 3, serial interfaces CLK, STB, DIO, SOP28; pin definition), page 15 (limits: VDD -0.5 to +7.0 V, operating temperature -40 to +85 °C; normal range VDD 5 V, VIH 0.7 VDD), page 16 (Fmax 1 MHz at 50 % duty). Text layer read. Accessed 2026-12-03.
3. maxint-rd, "TM16xx" Arduino library README: https://github.com/maxint-rd/TM16xx — TM1638 interface DIO/CLK/STB, the LED & KEY module with 8 x 7-segment digits, 8 LEDs and 8 keys, odd button wiring on some versions, common-anode QYF-TM1638 variant. Page text read. Accessed 2026-12-03.

## Cross-check
- Signal names and functions (STB, CLK, DIO) agree between Handson, Titan Micro and the library README; the order along the header comes from Handson alone.
- Supply: Handson 5 V, Titan Micro VDD 5 V (characteristics for 4.5 to 5.5 V).

## Choices
- `rows` with five rows of one pin (vertical header) like item tm1637_display; numbers are the pin names as on the board.
- STB is `signal`, CLK and DIO `data` (as for the TM1637 item).
- Specs: module values from Handson, chip limits (supply range, clock, temperature) from Titan Micro with chip conditions.

## Specs
Values are quoted as in the maker document; temperatures in °C, the catalog stores kelvin.

| Param | Value | Condition | Page / table |
| --- | --- | --- | --- |
| controller | TM1638 |  | Handson MDU1093 page 1, Controller: TM1638; Titan Micro TM1638 V2.2 page 1 |
| resolution | 8 digits, 8 LEDs, 8 keys |  | Handson MDU1093 page 1, Brief Data: Display Type 8-Digit 7-Segment, LED 8, Key 8 |
| interface | 3-wire serial (CLK, STB, DIO) |  | Handson MDU1093 page 1, Interface: 3 Lines Serial (CLK, STB, DIO); Titan Micro TM1638 V2.2 page 1, Serial interfaces (CLK, STB, DIO) |
| colour | Red digits and 8 red 3 mm LEDs |  | Handson MDU1093 page 1, LED: 8 Red Color 3mm; photograph page 2 |
| vsupply | typ 5 V | module | Handson MDU1093 page 1, Supply Voltage: 5V, and page 2, VCC 5~Vdc |
| vsupply | min 4.5 V, typ 5 V, max 5.5 V | TM1638 chip, electrical characteristics | Titan Micro TM1638 V2.2 page 15, Normal operating range VDD 5 V; Electrical Characteristics (VDD = 4.5 ~ 5.5 V) |
| fmax | max 1 MHz | clock CLK, duty ratio 50 % | Titan Micro TM1638 V2.2 page 16, Maximum clock frequency Fmax 1 MHz |
| top | min -40 °C, max 85 °C | TM1638 chip | Titan Micro TM1638 V2.2 page 15, Operating temperature Topt -40 ~ +85 °C |

## Spot-check
| Variant | No. | Name | Type | Reference |
| --- | --- | --- | --- | --- |
| - | VCC | VCC | power | Handson MDU1093 page 2, pin assignment VCC 5~Vdc, and the drawing/photograph silkscreen VCC at the top of J1 |
| - | GND | GND | ground | Handson MDU1093 page 2, GND Ground |
| - | STB | STB | signal | Handson MDU1093 page 2, STB Chip Select Input; Titan Micro TM1638 V2.2 page 1, STB pin |
| - | CLK | CLK | data | Handson MDU1093 page 2, CLK Clock Input |
| - | DIO | DIO | data | Handson MDU1093 page 2, DIO Data Input/output |

UNVERIFIED: the header order on boards of other sellers (only Handson's drawing and photograph were read); the LED and key wiring of the board (varies between versions per the library README).
