# microsd_module — microSD card module (SPI, 6-pin) / microSD-Kartenmodul (SPI, 6-polig)

Kind: cross-checked reproductions (two independent sites, one drawing and one photo with readable silk screen; no maker document exists that I could find)
Pins: 6; types: power 1, ground 1, signal 1, data 3

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| GND | GND | Ground | Masse | ground |
| VCC | VCC | 5 V supply; feeds the 3.3 V regulator of the card | 5-V-Versorgung; speist den 3,3-V-Regler der Karte | power |
| MISO | MISO | SPI data out of the card, to the controller | SPI-Daten aus der Karte, zum Controller | data |
| MOSI | MOSI | SPI data into the card, from the controller | SPI-Daten in die Karte, vom Controller | data |
| SCK | SCK | SPI clock from the controller | SPI-Takt vom Controller | data |
| CS | CS | SPI chip select of the card | SPI-Chipauswahl der Karte | signal |

The board prints names and no numbers; the pin "numbers" are the silk-screen names. Last Minute Engineers numbers the pins 1 (GND) to 6 (CS) in its own figure; those numbers are not on the board.

## View
Written for the module seen from above (component side), card slot at the top, header at the bottom: one row GND, VCC, MISO, MOSI, SCK, CS from left to right, `drawn: plug`. The other view (mirror) is the solder side.

Basis:
- Last Minute Engineers, figure "µSD Card Module Pinout" (viewed): drawing of the component side with the card socket at the top, regulator and 14-pin IC below it, the 6-pin header at the bottom edge, and the labels 1 GND, 2 VCC, 3 MISO, 4 MOSI, 5 SCK, 6 CS from left to right.
- components101, annotated photo (viewed): component side, card slot at the left, right-angle header at the right; the upright silk screen beside the pins reads CS, SCK, MOSI, MISO, VCC, GND from top to bottom, with matching captions. Turned so that the slot is at the top, this is GND, VCC, MISO, MOSI, SCK, CS from left to right, the same as the first figure. The photo also labels the "74LVC125A Level Shifter IC" and the "Voltage Regulator".

## Sources
1. Last Minute Engineers, "Interfacing Micro SD Card Module with Arduino", https://lastminuteengineers.com/arduino-micro-sd-card-module-tutorial/ and its figure https://lastminuteengineers.com/wp-content/uploads/arduino/Micro-SD-TF-Card-Module-Pinout-SPI.png — hardware overview (built-in regulator "that creates a steady 3.3V power supply"; "74LVC125A logic level shifter chip"), pin texts (VCC "should be connected to the Arduino's 5V pin"), "any voltage higher than 3.6V could permanently damage the card". Page read, figure viewed. Accessed 2026-11-29.
2. components101, "Micro SD Card Module", https://components101.com/modules/micro-sd-card-module-pinout-features-datasheet-alternatives and its image https://components101.com/sites/default/files/component_pin/Micro-SD-Card-Adapter-Module-Pinout.jpg — pin table (GND, VCC, MISO, MOSI, SCK, CS), "Operating Voltage: 4.5V - 5.5V DC", "3.3V voltage regulator, along with a 74LVC125A Level shifter IC". Page read, image viewed. Accessed 2026-11-29.

## Cross-check
Both sources agree on the six names, on their order and on the parts on the board. The supply range 4.5 to 5.5 V is given by components101 only; Last Minute Engineers says 5 V.

## Choices
- `rows` with one row, `outline: rect`, `contact: square`, `drawn: plug`, written for the view from above with the slot at the top.
- CS is `signal`, the three SPI lines `data`.
- Nothing is said about running the module from 3.3 V: neither source covers it. The datasheet of the 74LVC125A (Nexperia) could not be opened (HTTP 403), so no statement about its input tolerance is made beyond what the two sites say.
- Not covered: adapter boards without regulator and level shifter, and full-size SD modules.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| GND | GND | ground | LME figure pin 1, leftmost; components101 photo, silk GND at the end opposite CS |
| VCC | VCC | power | LME figure pin 2, "5V pin"; components101 photo silk VCC, 4.5 V - 5.5 V |
| MISO | MISO | data | LME figure pin 3; components101 photo silk MISO between VCC and MOSI |
| SCK | SCK | data | LME figure pin 5; components101 photo silk SCK next to CS |
| CS | CS | signal | LME figure pin 6, rightmost; components101 photo silk CS at the end of the header |

UNVERIFIED: no document of the board's maker exists that I could find; the regulator type and the behaviour on a 3.3 V supply are not stated by the sources. Clones differ; the silk screen decides.
