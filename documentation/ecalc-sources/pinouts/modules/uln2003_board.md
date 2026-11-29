# uln2003_board — ULN2003 stepper driver board (28BYJ-48) / ULN2003-Schrittmotortreiberplatine (28BYJ-48)

Kind: cross-checked reproductions for the board (a vendor tutorial's drawing and a kit maker's photo agree; no maker document exists), plus the chip maker's datasheet (TI) for the limits
Pins: 6; types: power 1, ground 1, signal 4

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| IN1 | IN1 | Control input of channel 1 (LED A); high switches this motor wire to ground | Steuereingang von Kanal 1 (LED A); High schaltet diese Motorleitung nach Masse | signal |
| IN2 | IN2 | Control input of channel 2 (LED B) | Steuereingang von Kanal 2 (LED B) | signal |
| IN3 | IN3 | Control input of channel 3 (LED C) | Steuereingang von Kanal 3 (LED C) | signal |
| IN4 | IN4 | Control input of channel 4 (LED D) | Steuereingang von Kanal 4 (LED D) | signal |
| - | - | Ground of the motor supply; connect it to the controller's ground | Masse der Motorversorgung; mit der Masse des Controllers verbinden | ground |
| + | + | Motor supply, marked 5-12V; 5 V for the 5 V motor | Motorversorgung, beschriftet 5-12V; 5 V für den 5-V-Motor | power |

The board prints names, no numbers; the pin "numbers" are the silk-screen names.

## View
Written for the green board seen from above (component side) with the white 5-pin motor socket at the top right and the four LEDs A to D beside it: `board` shape, `left` = IN1 to IN4 from the top (the silk continues with IN5 to IN7 on unfitted pads), `bottom` = one empty position, then "-" and "+" (the two further pins of that header carry the jumper).

Basis:
- Last Minute Engineers, "ULN2003 Driver Pinout" figure: drawing in this orientation; IN1 to IN4 at the left header, "- +" under the bottom header with a jumper to the right of "+", motor connector at the top.
- SunFounder documentation, photo of the board: silk "IN1" to "IN7" down the left edge with four pins fitted, bottom header with silk "- +" and "5--12V" and a jumper on its right half, socket at the top right, LEDs A to D.

## Sources
1. Texas Instruments, "ULN200x, ULQ200x High-Voltage, High-Current Darlington Transistor Arrays", SLRS027T, December 1976, revised March 2025: https://www.ti.com/lit/ds/symlink/uln2003a.pdf — page 1 ("500mA-rated collector current (single output)", "High-voltage outputs: 50V"), section 7.1 ("The ULN2003A device has a series base resistor to each Darlington pair, thus allowing operation directly with TTL or CMOS operating at supply voltages of 5 V or 3.3 V", open collector outputs with suppression diodes). Text layer read. Accessed 2026-11-29.
2. Last Minute Engineers, "Control 28BYJ-48 Stepper Motor with ULN2003 Driver & Arduino": https://lastminuteengineers.com/28byj48-stepper-motor-arduino-tutorial/ with the figures https://lastminuteengineers.com/wp-content/uploads/arduino/ULN2003-Stepper-Motor-Driver-Pinout.png and .../28BYJ48-Stepper-Motor-Pinout.png — figures read as images; page text via the fetch tool: IN1 to IN4 control inputs, GND, VCC "supplies power to the motor", keyed motor connector, ON/OFF jumper that disables the motor, motor 5 V and about 240 mA, the red wire is the common connection of the coil centre taps and always goes to the positive supply. Accessed 2026-11-29.
3. SunFounder, component documentation "Stepper Motor" (Da Vinci kit): https://docs.sunfounder.com/projects/davinci-kit/en/latest/_shared/component/cpn_stepper_motor.html with the photo .../_images/step_uln2003.png — photo read as an image; text: a high signal at IN1 turns OUT1 low. Accessed 2026-11-29.
4. Joy-IT, "28BYJ-48 Stepper Motor SBC-Moto1" manual (German), edition 2024-05-08: https://joy-it.net/files/files/Produkte/SBC-Moto1/SBC-Moto1_Anleitung_2024-05-08.pdf — page 2, device overview of Joy-IT's own board: 1 to 4 IN1 to IN4 (control inputs for motor connections A to D), 5 GND, 6 GND, 7 VCC 5-12 V, 8 enable jumper that interrupts the motor supply, 9 motor socket, 10 status LEDs (active low). Rendered and read. Accessed 2026-11-29.
5. components101, "28BYJ-48 Stepper Motor": https://components101.com/motors/28byj-48-stepper-motor — wire table read via the fetch tool: orange, pink, yellow and blue coil wires, red +5 V common. Accessed 2026-11-29.
6. Elecrow, wiki "ULN2003 Stepper Motor Driver": https://elecrow.com/wiki/uln2003-stepper-motor-driver.html (photo and schematic read as images) and Protosupplies, "Stepper Motor with ULN2003A Driver Board": https://protosupplies.com/product/stepper-motor-with-uln2003a-driver-board/ — both for the other, small board with a 1 × 6 header VDD, IN1, IN2, IN3, IN4, GND. Accessed 2026-11-29.

## Cross-check
- Sources 2 and 3 agree on the green board: order IN1 to IN4, the "- +" header with the jumper, the position of the socket and LEDs. Source 4 is a different board of the same arrangement with an extra GND pin and confirms the roles (IN1 to IN4 for outputs A to D, the supply jumper).
- Motor wires: sources 2 and 5 agree that red is the common wire to + and that the phase wires are blue, pink, yellow and orange. They number the plug differently (source 2 draws the wires in the order blue, pink, red, orange, yellow at the motor, source 5 lists 1 orange, 2 pink, 3 yellow, 4 blue, 5 red), and only Elecrow's schematic, for another board, ties colours to the driver outputs. The socket's pin order is therefore left out.
- Input polarity: TI (Darlington sinks when the input is high) and source 3 agree.

## Choices
- `board` shape with the inputs at the left and the supply pins at the bottom; `connector: none` (the motor socket is not a pin list here).
- The supply pins keep the silk names "-" and "+".
- The two jumper pins and the unfitted IN5 to IN7 pads are not pins of the item; the notes describe them.
- The other common layout (1 × 6 header) is named in the notes, verified by the two documents of source 6, but not drawn: a variant must share the shape.
- The "about 240 mA" is a vendor figure (sources 2 and 6) and is marked as such.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| IN1 | IN1 | signal | LME figure, topmost pin of the left header; SunFounder photo, silk IN1 |
| IN4 | IN4 | signal | LME figure, fourth pin; SunFounder photo; Joy-IT section 2, IN4 for motor connection D |
| - | - | ground | LME figure, "-" = GND; SunFounder photo, silk "- +" |
| + | + | power | LME figure, "+" = VCC beside the jumper; SunFounder photo, silk "5--12V" |

UNVERIFIED: no document of the board's maker exists. The pin order of the 5-pin motor socket and the assignment of wire colours to IN1 to IN4 are not in the catalog. Which of the two jumper pins is tied to "+" was not determined.
