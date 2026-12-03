# tm1637_display — TM1637 4-digit 7-segment display module (4-pin) / TM1637-Modul mit 4-stelliger 7-Segment-Anzeige (4-polig)

Kind: cross-checked reproductions (Last Minute Engineers figure and text, Random Nerd Tutorials photo and table, a Rajguru Electronics module sheet) plus the chip maker's datasheet (Titan Micro TM1637) for the signals and levels; no document of the original board maker exists
Pins: 4; types: power 1, ground 1, data 2

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| CLK | CLK | Clock input of the two-wire interface | Takteingang der Zweidraht-Schnittstelle | data |
| DIO | DIO | Data input and output (bidirectional); not I2C | Dateneingang und -ausgang (bidirektional); kein I2C | data |
| VCC | VCC | Supply, 5 V (TM1637: 4.5 to 5.5 V; vendors also state 3.3 V) | Versorgung, 5 V (TM1637: 4,5 bis 5,5 V; Anbieter nennen auch 3,3 V) | power |
| GND | GND | Ground (square pad) | Masse (quadratisches Pad) | ground |

The board prints no pin numbers; the pin "numbers" are the printed names. Last Minute Engineers numbers them 4 CLK, 3 DIO, 2 VCC, 1 GND.

## View
Written for the module seen from the front (display facing you) with the angled 4-pin header at the right edge: from top to bottom CLK, DIO, VCC, GND. The shape is four rows of one pin (a vertical header), `drawn: plug`. The mirror image is the back of the module: header at the left, the same order from top to bottom.

Basis:
- Last Minute Engineers, figure "TM1637 Module Pinout": front view with the digits, header J1 at the right, pins labelled CLK (4), DIO (3), VCC (2), GND (1) from top to bottom.
- Random Nerd Tutorials, photo "TM1637 Display Module Pins": back of the blue board with the TM1637 chip, header at the left, silkscreen CLK, DIO, VCC, GND from top to bottom, the GND pad square. It is the mirror image of the front view, as expected.

## Sources
1. Last Minute Engineers, "Interfacing TM1637 4-Digit 7-Segment Display with Arduino": https://lastminuteengineers.com/tm1637-arduino-tutorial/ — pinout text (CLK clock input, DIO data input/output, VCC "Connect it to a 3.3V to 5V power source", GND), "about 80 mA" at full brightness, "compatible with both 5V microcontrollers ... and 3.3V microcontrollers", "its own special two-wire communication protocol ... isn't a standard protocol like I2C"; figure https://lastminuteengineers.com/wp-content/uploads/arduino/TM1637-4-Digit-7-Segment-Display-Module-Pinout.png (image read). Accessed 2026-11-29.
2. Random Nerd Tutorials, "ESP32 with TM1637 4-Digit LED 7-Segment Display (Arduino IDE)": https://randomnerdtutorials.com/esp32-tm1637-4-digit-7-segment-display-arduino/ — wiring table (CLK, DIO, VCC, GND) and photo https://i0.wp.com/randomnerdtutorials.com/wp-content/uploads/2026/01/TM1637-Display-pins.jpg (image read). Accessed 2026-11-29.
3. Rajguru Electronics, "TM1637 Based 4 Bits Red Digital Tube LED Display Module" (vendor sheet, 3 pages): https://cdn.shopify.com/s/files/1/0647/7702/7824/files/tm1637-based-4-bits-red-digital-tube-led-display-module.pdf — "The display module has 4 pins: VCC & GND, CLK - Clock; connect to any digital pin, DIO - Data I/O; connect to any digital pin". Text layer read. Accessed 2026-11-29.
4. Titan Micro Electronics, "LED Drive Control Special Circuit TM1637", V2.4 (English), copy hosted by Akizuki Denshi: https://akizukidenshi.com/goodsaffix/TM1637_V2.4_EN.PDF — function features (two-wire serial interface CLK, DIO; common anode display 8 segments x 6 digits), pin functions (DIO 17 data input/output, CLK 18 clock input, VDD 16, GND 1), interface description (start and stop conditions, ACK pulls DIO low at the falling edge of the 8th clock), recommended operating conditions (VDD 5 V, VIH 0.7 VDD, VIL 0.3 VDD), electrical characteristics for VDD = 4.5 - 5.5 V, absolute maximum (VDD -0.5 to +7.0 V, logic input -0.5 to VDD + 0.5 V). Text layer read. Accessed 2026-11-29.

## Cross-check
- Header order CLK, DIO, VCC, GND from top to bottom: the front-view figure of Last Minute Engineers and the back-view photo of Random Nerd Tutorials agree (one is the mirror image of the other). The Rajguru sheet confirms the four signals, not their order.
- Supply: Titan Micro 5 V (4.5 to 5.5 V) against 3.3 to 5 V stated by Last Minute Engineers; Random Nerd Tutorials says it is "not sure if this display works with 3.3V". The notes give both and say whose statement each is.
- The protocol is called non-I2C by Last Minute Engineers; Titan Micro's datasheet shows start, stop and ACK but no address byte, which agrees.

## Choices
- `rows` with four rows of one pin (vertical header), `outline: rect`, `contact: square`, `drawn: plug`, front view.
- Pin "numbers" are the printed names; the numbers 1 to 4 of Last Minute Engineers are its own and are only mentioned in the record.
- CLK and DIO are `data`.
- Whether the board has pull-up resistors on CLK and DIO was not verified and is not stated.
- Not covered: 6-digit TM1637 modules, the Grove 4-Digit Display, TM1638 key-and-LED boards.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| CLK | CLK | data | Last Minute Engineers pinout figure, top pin CLK; Random Nerd Tutorials photo of the back, top pin CLK; Titan Micro TM1637 V2.4, CLK clock input |
| DIO | DIO | data | Last Minute Engineers figure, second pin DIO; Random Nerd Tutorials photo, second pin DIO; Titan Micro, DIO data input/output |
| VCC | VCC | power | Last Minute Engineers figure, third pin VCC (3.3V to 5V); Random Nerd Tutorials photo, third pin VCC; Titan Micro, VDD 5 V |
| GND | GND | ground | Last Minute Engineers figure, bottom pin GND; Random Nerd Tutorials photo, bottom pin GND with the square pad |

## Specs
Values are quoted as in the cited source; temperatures in °C, the catalog stores kelvin.

| Param | Value | Condition | Source / page |
| --- | --- | --- | --- |
| controller | TM1637 |  | Titan Micro TM1637 V2.4, function features |
| resolution | 4 digits × 7 segments |  | Last Minute Engineers TM1637 tutorial, 4-digit 7-segment display; Rajguru Electronics, 4 Bits Red Digital Tube |
| interface | 2-wire serial (CLK, DIO) |  | Titan Micro TM1637 V2.4, two-wire serial interface CLK, DIO; Last Minute Engineers, not a standard protocol like I2C |
| colour | Red (Rajguru Electronics module) |  | Rajguru Electronics, TM1637 Based 4 Bits Red Digital Tube LED Display Module |
| vsupply | min 4.5 V, typ 5 V, max 5.5 V | TM1637 chip, electrical characteristics | Titan Micro TM1637 V2.4 page 9, Normal working range VDD 5 V; Electrical character VDD = 4.5 - 5.5 V |
| vsupply | min 3.3 V, max 5 V | module as stated by Last Minute Engineers | Last Minute Engineers TM1637 tutorial, VCC: connect it to a 3.3V to 5V power source |
| icc | typ 80 mA | module, all segments at full brightness | Last Minute Engineers TM1637 tutorial, about 80 mA at full brightness |
| top | min -40 °C, max 85 °C | TM1637 chip | Titan Micro TM1637 V2.4 page 9, Work temperature Topt -40 ~ +85 °C |

UNVERIFIED: no document of the board's maker; pull-up resistors on CLK and DIO; operation at 3.3 V (stated by one vendor source, outside the chip maker's specified range).
