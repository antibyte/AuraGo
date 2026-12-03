# nextion_hmi — Nextion HMI display (4-pin) / Nextion HMI display (4-polig)

Kind: maker documents of the display maker (Nextion / Itead: Basic series introduction, datasheet NX3224T024, FAQ); the pin order is the one stated in the Basic series introduction
Pins: 4; types: power 1, ground 1, data 2

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | +5V | Supply, 4.75 to 7 V, 5 V recommended (red wire of the cable) | Versorgung, 4,75 bis 7 V, empfohlen 5 V (rote Ader des Kabels) | power |
| 2 | TX | Serial output of the display (3.3 V TTL), to RX of the controller (blue wire) | Serieller Ausgang des Displays (3,3-V-TTL), an RX des Controllers (blaue Ader) | data |
| 3 | RX | Serial input of the display, from TX of the controller; accepts 2.0 to 5.0 V (yellow wire) | Serieller Eingang des Displays, von TX des Controllers; nimmt 2,0 bis 5,0 V an (gelbe Ader) | data |
| 4 | GND | Ground (black wire) | Masse (schwarze Ader) | ground |

## View
`rows` with one row of 4 in the order +5V, TX, RX, GND, `drawn: plug`; the maker documents read do not say on which board edge the connector sits or from which side it is seen, so the view captions describe only the order and the mirror image. Basis: Basic series introduction (XH2.54 4P (+5V, TX, RX, GND)); the FAQ's connection list (5V, GND, TX, RX with the cable colours); the product photograph of the NX3224T024 (blue board with two mounting-hole strips left and right of the display, no connector visible from the front).

## Sources
1. Nextion (Itead), "BASIC SERIES INTRODUCTION": https://nextion.tech/basic-series-introduction/ (page dated 2026-06-18) — features: "XH2.54 4P (+5V, TX, RX, GND) TTL serial interface", TFT RGB 65K resistive touchscreen, 4/16 MB memory. Page text read. Accessed 2026-12-03.
2. Nextion, datasheet "NX3224T024": https://nextion.tech/datasheets/nx3224t024/ (page dated 2026-09-17) — specifications (65536 colours, 320 x 240, resistive touch), electronic characteristics (operating voltage 4.75 / 5 / 7 V, operating current 90 mA at 5 V and 100 % brightness, sleep mode 15 mA, recommended supply 5 V 500 mA), working environment (-20 / 25 / 70 °C), interfaces performance (baud rate 2400 to 921600, serial port mode TTL 3.3 V, serial port 4Pin_2.54mm, output high 3.0 / 3.2 V, input high 2.0 / 3.3 / 5.0 V), microSD socket only for firmware and HMI upgrade. Page text read. Accessed 2026-12-03.
3. Nextion, "FAQs", entry "Connecting Nextion to a Control Device": https://nextion.tech/faqs/ — "Nextion is a 5V TTL Serial HMI device"; 5V (Red) to 5V, GND (Black) to GND, TX (Blue) to RX, RX (Yellow) to TX; entry "Flashing or blurred screen when powered on" (power supply); entry on TJC devices. Page text read. Accessed 2026-12-03.
4. Nextion, product photograph of the NX3224T024: https://cdn.nextion.tech/wp-content/uploads/2021/07/nextion_basic_2.4.jpg — front view of the blue board with the glass and black bezel. Image read. Accessed 2026-12-03.

## Cross-check
- Pin order (Basic series introduction) and the FAQ's list agree on the four signals; the wire colours come from the FAQ.
- Logic level: the datasheet gives a 3.3 V TTL serial mode and 2.0 to 5.0 V inputs; the FAQ calls the device 5 V TTL; the notes state both.

## Choices
- Wire colours (red, blue, yellow, black) are set on the pins because the maker's FAQ names them for the supplied cable.
- TX and RX are named from the display's side, as in the FAQ's connection list (display TX to control device RX).
- Specs from the datasheet of one model (NX3224T024); other Basic series models differ in size, current and memory.

## Specs
Values are quoted as in the maker document; temperatures in °C, the catalog stores kelvin.

| Param | Value | Condition | Page / table |
| --- | --- | --- | --- |
| controller | Nextion (on-board processor) |  | Nextion Basic Series Introduction, Onboard processor and memory |
| resolution | 320 × 240 |  | Nextion NX3224T024 datasheet, Specifications, Resolution 320×240 pixel |
| size | 2.4 inch (NX3224T024) |  | Nextion NX3224T024 datasheet page title and 2.4” dimension |
| interface | TTL serial (UART) |  | Nextion NX3224T024 datasheet, Interfaces Performance: Serial Port Mode TTL 3.3V, Serial Port 4Pin_2.54mm |
| touch | Resistive |  | Nextion NX3224T024 datasheet, Specifications, Touch type Resistive |
| colour | 65536 colours (RGB565) |  | Nextion NX3224T024 datasheet, Specifications, Color 64K 65536 colors, 16 bit 565 |
| vsupply | min 4.75 V, typ 5 V, max 7 V |  | Nextion NX3224T024 datasheet, Electronic Characteristics, Operating Voltage 4.75 / 5 / 7 V |
| icc | typ 90 mA | VCC = 5 V, brightness 100 % | Nextion NX3224T024 datasheet, Electronic Characteristics, Operating Current 90 mA |
| icc | typ 15 mA | sleep mode | Nextion NX3224T024 datasheet, Electronic Characteristics, SLEEP Mode 15 mA |
| vih | min 2 V, typ 3.3 V, max 5 V | serial input RX | Nextion NX3224T024 datasheet, Interfaces Performance, Input High Voltage 2.0 / 3.3 / 5.0 V |
| top | min -20 °C, max 70 °C |  | Nextion NX3224T024 datasheet, Working Environment, Working Temperature -20 / 25 / 70 °C (5V, humidity 60 %) |

## Spot-check
| Variant | No. | Name | Type | Reference |
| --- | --- | --- | --- | --- |
| - | 1 | +5V | power | Nextion Basic Series Introduction, XH2.54 4P (+5V, TX, RX, GND); Nextion FAQ, 5V (Red) |
| - | 2 | TX | data | Nextion Basic Series Introduction, second contact TX; Nextion FAQ, TX (Blue) to the control device's RX |
| - | 3 | RX | data | Nextion Basic Series Introduction, third contact RX; Nextion FAQ, RX (Yellow) to the control device's TX |
| - | 4 | GND | ground | Nextion Basic Series Introduction, fourth contact GND; Nextion FAQ, GND (Black) |

UNVERIFIED: the position and orientation of the connector on the board (not stated); the connectors and electrical data of the other Nextion series; whether the Basic series models of other sizes have the same pin order (the Basic series introduction states it for the series).
