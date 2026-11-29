# l298n_module — L298N motor driver module / L298N-Motortreibermodul

Kind: cross-checked reproductions for the board (three independent vendor documents agree, a fourth differs in one figure; no maker document exists), plus the chip maker's datasheet (ST) for the signals and limits
Pins: 13; types: power 2, ground 1, signal 10

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 12V | +12V | Motor supply input (VS of the L298); vendors give 5 to 35 V | Eingang der Motorversorgung (VS des L298); die Anbieter nennen 5 bis 35 V | power |
| GND | GND | Ground of motor supply and logic; connect it to the controller's ground | Masse von Motorversorgung und Logik; mit der Masse des Controllers verbinden | ground |
| 5V | +5V | Logic supply (VSS): 5 V output with the regulator jumper fitted, 5 V input with the jumper removed | Logikversorgung (VSS): 5-V-Ausgang mit gestecktem Regler-Jumper, 5-V-Eingang bei gezogenem Jumper | power |
| ENA | ENA | Enable of bridge A (OUT1, OUT2), active high; PWM input for the speed | Freigabe der Brücke A (OUT1, OUT2), aktiv high; PWM-Eingang für die Drehzahl | signal |
| IN1 | IN1 | Input 1 of bridge A; with IN2 it sets the direction of the motor at OUT1 and OUT2 | Eingang 1 der Brücke A; legt mit IN2 die Drehrichtung des Motors an OUT1 und OUT2 fest | signal |
| IN2 | IN2 | Input 2 of bridge A | Eingang 2 der Brücke A | signal |
| IN3 | IN3 | Input 3, bridge B; with IN4 it sets the direction of the motor at OUT3 and OUT4 | Eingang 3, Brücke B; legt mit IN4 die Drehrichtung des Motors an OUT3 und OUT4 fest | signal |
| IN4 | IN4 | Input 4, bridge B | Eingang 4, Brücke B | signal |
| ENB | ENB | Enable of bridge B (OUT3, OUT4), active high; PWM input for the speed | Freigabe der Brücke B (OUT3, OUT4), aktiv high; PWM-Eingang für die Drehzahl | signal |
| OUT1 | OUT1 | Output 1 of bridge A (motor A) | Ausgang 1 der Brücke A (Motor A) | signal |
| OUT2 | OUT2 | Output 2 of bridge A (motor A) | Ausgang 2 der Brücke A (Motor A) | signal |
| OUT4 | OUT4 | Output 4 of bridge B (motor B) | Ausgang 4 der Brücke B (Motor B) | signal |
| OUT3 | OUT3 | Output 3 of bridge B (motor B) | Ausgang 3 der Brücke B (Motor B) | signal |

The board prints names, no pin numbers; the pin "numbers" are the names without the plus sign.

## View
Written for the board seen from above (component side) with the heat sink of the L298N at the top edge. `board` shape:

- bottom edge, left to right: 3-way screw terminal +12V, GND, +5V, then the 6-pin header ENA, IN1, IN2, IN3, IN4, ENB (one empty position drawn between terminal and header);
- left edge: 2-way screw terminal, OUT1 above OUT2;
- right edge: 2-way screw terminal, OUT4 above OUT3.

Basis:
- Joy-IT manual, section 2 "PIN Belegung": photo from above, heat sink at the top, numbered 1 and 2 at the left terminal (silk OUT1 above, OUT2 below), 4, 5, 6 at the bottom-left terminal, 7 to 12 at the header, 14 (top, silk OUT4) and 13 (bottom, silk OUT3) at the right terminal.
- Last Minute Engineers pinout figure: drawing in the same orientation with the silk "+12V GND +5V" over the 3-way terminal, "ENA IN1 IN2 IN3 IN4 ENB" at the header (with "+5V" printed above the ENA and ENB jumper positions), OUT1/OUT2 at the left and OUT4 (top)/OUT3 (bottom) at the right.
- components101 pinout photo (perspective): 12V at the outer end of the 3-way terminal, then GND, 5V, then ENA, IN1, IN2, IN3, IN4, ENB; OUT1/OUT2 on the side of the 12V end, OUT3/OUT4 on the side of the ENB end.

## Sources
1. STMicroelectronics, "L298 Dual full-bridge driver", datasheet dated "Jenuary 2000", 13 pages. st.com (https://www.st.com/resource/en/datasheet/l298.pdf) timed out; read as the copy hosted by SparkFun: https://cdn.sparkfun.com/assets/7/1/d/6/c/Full-Bridge_Motor_Driver_Dual_-_L298N.pdf — page 1 (operating supply voltage up to 46 V, total DC current up to 4 A, logical "0" input voltage up to 1.5 V), page 2 (absolute maximum ratings: VS 50 V, VSS 7 V, VI and Ven -0.3 to 7 V, IO 3 A non-repetitive, 2.5 A repetitive, 2 A DC; pin connections Multiwatt15), page 3 (pin functions: 1;15 Sense A; Sense B, 2;3 Out 1; Out 2, 4 VS, 5;7 Input 1; Input 2, 6;11 Enable A; Enable B "the L state disables the bridge", 8 GND, 9 VSS, 10;12 Input 3; Input 4, 13;14 Out 3; Out 4; electrical characteristics: VS VIH+2.5 to 46 V, VSS 4.5 / 5 / 7 V, ViL -0.3 to 1.5 V, ViH 2.3 V to VSS, Ven the same, total drop 1.80 to 3.2 V at 1 A and 4.9 V max at 2 A). Pages 2 and 3 rendered and read. Accessed 2026-11-29.
2. Joy-IT (SIMAC Electronics), "MotoDriver2" manual (German), edition 19.05.2017, 6 pages, copy at ELV: https://media.elv.com/file/145162_motormodul_um.pdf — page 3 (L298N, logic voltage 5 V, drive voltage 5 V to 35 V, 2 A, max. 25 W), page 4 (photo and table: 1 DC Motor 1 +, 2 DC Motor 1 GND, 3 12V Jumper, 4 Stromversorgung +, 5 Stromversorgung GND, 6 5V Ausgang (wenn Jumper 3 gesetzt), 7 DC Motor 1 Jumper, 8 to 11 Input 1 to 4, 12 DC Motor 2 Jumper, 13 and 14 DC Motor 2; note: remove the jumper at position 3 if the supply is above 12 V, the 5 V output is only active with the jumper fitted). Rendered and read. Accessed 2026-11-29.
3. Last Minute Engineers, "Interface L298N DC Motor Driver Module with Arduino": https://lastminuteengineers.com/l298n-dc-stepper-driver-arduino-tutorial/ and its figure https://lastminuteengineers.com/wp-content/uploads/arduino/L298N-Motor-Driver-Module-Pinout.png — figure read as an image; page text (via the fetch tool): VS often labelled +12V, VSS 5 V logic supply that is an output with the regulator jumper in place and must be fed with the jumper removed, remove the jumper above 12 V, ENA and ENB tied to 5 V by jumpers. Accessed 2026-11-29.
4. components101, "L298N Motor Driver Module": https://components101.com/modules/l293n-motor-driver-module and its figure https://components101.com/sites/default/files/component_pin/L298N-Module-Pinout.jpg — figure read as an image; page text: 78M05 regulator enabled only with the jumper placed, 5V pin usable as output up to a 12 V supply, jumper not to be placed above 12 V and 5 V to be given through the 5V terminal; driver voltage 5-35 V. Accessed 2026-11-29.
5. Handson Technology, "User Guide L298N Dual H-Bridge Motor Driver", SKU MDU-1049, 7 pages: http://www.handsontec.com/dataspecs/L298N%20Motor%20Driver.pdf — page 1 (power supply DC 5 V - 35 V, input levels low -0.3 to 1.5 V, high 2.3 V to Vss), page 2 (schematic: IN1 to IN4 at L298N pins 5, 7, 10, 12, ENA/ENB at pins 6, 11, ISEN A and ISEN B to GND, 78M05 from VCC through jumper J8 to +5V, J6: 1 VCC, 2 GND, 3 +5V), page 3 (photo with callouts). Rendered and read. Accessed 2026-11-29.

## Cross-check
- Header order ENA, IN1, IN2, IN3, IN4, ENB: sources 2, 3, 4 and the photo of source 5 agree.
- Supply terminal: sources 2, 3 and 4 agree on +12V (outer end), GND (middle), +5V (next to ENA). The callouts in the photo of source 5 (page 3) name the three screws "+5V Power, Power GND, +12V Power" from the outer end, the opposite assignment. The same guide's stepper example uses the numbering of source 2 (motor supply 4, 5 V 6 next to the jumper 7), so its figure is taken as mislabelled. Resolved 3 to 1 for +12V at the outer end; the note tells the reader that the silk screen decides. The review of 2026-11-29 added an independent photo of a real board (blog New Screwdriver, "Circuit Schematic of Generic L298N Driver Board", https://roger-random.github.io/newscrewdriver/2021/01/28/circuit-schematic-of-generic-l298n-driver-board, picture https://newscrewdriver.com/wp-content/uploads/2021/01/l298n-front-and-back.jpg, viewed): heat sink at the top, the silk "+12V GND +5V" readable above the 3-way terminal from left to right, OUT1 above OUT2 at the left, OUT4 above OUT3 at the right, IN1 to IN4 with a jumper position at each end of the header. It confirms the order of sources 2, 3 and 4; the same page states that the sense pins are tied to ground, that the ENA and ENB jumpers tie the pins to +5V and that the third jumper feeds the 78M05 from +12V.
- Motor terminals: sources 2 and 3 show the silk OUT1/OUT2 (left) and OUT4 above OUT3 (right); source 4 agrees on the sides.
- The 5 V terminal as output or input, and the 12 V rule for the jumper: sources 2, 3 and 4 agree; the schematic of source 5 shows the regulator fed through the jumper.
- Supply range: the vendors (2, 4, 5) state 5 to 35 V, the chip maker 46 V operating; the board's capacitors are marked 35 V in the photos. Both are in the notes.

## Choices
- `board` shape in the view of sources 2 and 3; two empty positions above the motor terminals because they sit in the lower half of the side edges; one empty position between the screw terminal and the header.
- Pin names follow the silk screen as drawn by source 3 ("+12V", "+5V"); the numbers are these names without the plus sign.
- Motor outputs are `signal`, like the outputs of the `l293d` item; enables and inputs are `signal`.
- The 5 V pins behind ENA and ENB (jumper positions) are not listed as pins; the notes and the pin notes describe the jumpers.
- The 0.5 A that source 3 gives for the 5 V output is not in the catalog (one source).
- Not covered: the L298N board variants with another outline (for example boards with a 2 × 4 header), the Multiwatt pins of the bare chip.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| 12V | +12V | power | Joy-IT section 2, pin 4 "Stromversorgung +"; LME figure silk "+12V"; components101 figure "12V" |
| GND | GND | ground | Joy-IT pin 5; LME figure "GND"; components101 "GND" |
| 5V | +5V | power | Joy-IT pin 6 "5V Ausgang (wenn Jumper 3 gesetzt)"; LME figure "+5V"/VSS; ST pin functions, VSS 4.5 to 7 V |
| ENA | ENA | signal | LME figure; Joy-IT pin 7; ST "Enable A" |
| IN3 | IN3 | signal | LME figure; Joy-IT pin 10 "Input 3"; ST "Input 3" (bridge B) |
| OUT3 | OUT3 | signal | Joy-IT photo silk OUT3 (lower right, pin 13); LME figure; ST "Out 3" |

UNVERIFIED: no document of the board's original maker exists. The current that the on-board regulator can deliver, and which IN level gives which polarity at the outputs, are not stated in the catalog. Clone boards may differ; the silk screen decides.
