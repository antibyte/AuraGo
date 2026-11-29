# inmp441_module — INMP441 I2S microphone module (6 pads) / INMP441-I2S-Mikrofonmodul (6 Pads)

Kind: cross-checked reproductions for the pad layout (two independent publishers; the module has no maker document), chip maker's datasheet (InvenSense) for the signals and limits
Pins: 6; types: power 1, ground 1, signal 1, data 3

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| SCK | SCK | I2S serial clock (bit clock), input; 64 cycles per WS frame | I2S-Takt (Bittakt), Eingang; 64 Takte je WS-Rahmen | data |
| WS | WS | I2S word select (left/right clock), input | I2S Word Select (Links/Rechts-Takt), Eingang | data |
| L/R | L/R | Channel select, input: low = left channel, high (VDD) = right channel | Kanalwahl, Eingang: low = linker Kanal, high (VDD) = rechter Kanal | signal |
| SD | SD | I2S serial data, output (tri-state outside its channel) | I2S-Daten, Ausgang (hochohmig außerhalb des eigenen Kanals) | data |
| VDD | VDD | Supply 1.8 to 3.3 V; not 5 V | Versorgung 1,8 bis 3,3 V; nicht 5 V | power |
| GND | GND | Ground | Masse | ground |

The board prints names and no numbers; the pin "numbers" are the printed names.

## View
Written for the round board seen from its labelled side: the side with the silk screen, the sound hole and the microphone symbol, without parts, turned so that the print is upright. Two rows of three pads: SCK, WS, L/R above; SD, VDD, GND below. `rows`, `drawn: plug`. The other view (mirror image) is the component side with the INMP441 chip: L/R, WS, SCK above and GND, VDD, SD below.

Basis:
- Random Nerd Tutorials, photo "INMP441 Microphone I2S Module Pinout Top": the labelled side with the hole; silk "SCK WS L/R" under the upper three pads and "SD VDD GND" above the lower three, both from left to right.
- components101, pinout figure: the component side (chip marked "441"); upper row from the left L/R, WS, SCK; lower row GND, VDD, SD. This is the mirror image of the photo above, as it must be for the other side of the same board.
- InvenSense datasheet: the INMP441 is a bottom-port microphone, so the sound enters through a hole in the board from the side opposite to the chip, which is the labelled side.

## Sources
1. InvenSense Inc., "INMP441 Omnidirectional Microphone with Bottom Port and I2S Digital Output", Document Number DS-INMP441-00, Revision 1.1, 05/21/2014, copy at CERN: https://microcontroller-course.web.cern.ch/Project_Material/resources/INMP441.pdf — table 1 (supply voltage 1.62 to 3.63 V in the specification table), table 2 (VIH 0.7 × VDD, VIL 0.25 × VDD for L/R, WS, SCK), table 3 (SCK frequency 0.5 to 3.2 MHz), table 4 (absolute maximum: supply -0.3 V to +3.63 V; digital pin input -0.3 V to VDD + 0.3 V or 3.63 V, whichever is less), table 6 (pin functions: SCK, SD "tri-states when not actively driving the appropriate output channel", 100 kΩ pull-down on the SD trace, WS, L/R low = left, high = right, VDD "Power, 1.8 V to 3.3 V", CHIPEN), section "I2S data interface" (slave port, I2S, 24-bit, two's complement, MSB first, 64 SCK cycles in each WS stereo frame; stereo pair shares SD), section on power (do not supply active clocks while VDD is unpowered). Text layer extracted and read; the pin-out drawing of the chip package was not rendered and is not needed for the module. TDK's own download URL redirected to a navigation page. Accessed 2026-11-29.
2. Rui Santos and Sara Santos, Random Nerd Tutorials, "ESP32 with INMP441 I2S Omnidirectional Microphone Module (Arduino IDE)" (images uploaded 2026/09): https://randomnerdtutorials.com/esp32-inmp441-i2s-microphone-arduino/ — pin table (L/R to GND = left, to 3V3 = right; WS; SCK; SD; GND; VDD 3.3 V); photos https://i0.wp.com/randomnerdtutorials.com/wp-content/uploads/2026/09/INMP441-Microphone-I2S-Module-Pinout-Top.jpg (labelled side) and https://i0.wp.com/randomnerdtutorials.com/wp-content/uploads/2026/09/INMP441-Microphone-I2S-Module-Sensor-Back.jpg (chip side with the pin headers). Both looked at. Accessed 2026-11-29.
3. components101, "INMP441 MEMS High Precision Omnidirectional Microphone Module", 27 October 2023: https://components101.com/node/2545 — pin table (SCK, SD, WS, L/R, VDD 1.8 V to 3.3 V, GND), "six pins, three on each side"; pinout figure https://components101.com/sites/default/files/component_pin/INMP441-Pinout.jpg (looked at). Accessed 2026-11-29.

## Cross-check
- Layout: the photo of the labelled side (source 2) and the drawing of the component side (source 3) are mirror images of each other on all six pads, so they describe the same board.
- Signals: both vendors' tables use the datasheet's names and meanings; L/R low = left in all three.
- Supply: datasheet pin table and components101 1.8 to 3.3 V; the datasheet's specification table gives 1.62 to 3.63 V and the absolute maximum 3.63 V. Random Nerd Tutorials uses 3.3 V.

## Choices
- Shape `rows` (two rows of three) instead of `board`: the labelled side is the side without parts, which a `board` (always the component side) could not state, and `rows` gives both sides as plug and socket view.
- I2S lines `data`, L/R `signal`.
- CHIPEN of the chip is not on the module's pads and is not described; how the module wires it was not found in a source.
- Not covered: whether a module carries its own pull-down on SD or L/R (the parts on the board were not identified), rectangular INMP441 boards.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| SCK | SCK | data | RNT photo, upper row left; components101 figure, upper row right (component side); datasheet table 6 |
| WS | WS | data | RNT photo, upper row centre; components101 figure, upper row centre; datasheet table 6 |
| L/R | L/R | signal | RNT photo, upper row right; components101 figure, upper row left; datasheet table 6 |
| SD | SD | data | RNT photo, lower row left; components101 figure, lower row right; datasheet table 6 |
| VDD | VDD | power | RNT photo, lower row centre; components101 figure, lower row centre; datasheet tables 4 and 6 |
| GND | GND | ground | RNT photo, lower row right; components101 figure, lower row left; datasheet table 6 |

UNVERIFIED: no document of a module maker exists; the wiring of CHIPEN and of any pull-down resistors on the module; other board shapes sold under the same name.
