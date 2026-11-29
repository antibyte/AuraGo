# pca9685_module — PCA9685 16-channel PWM/servo driver / PCA9685 16-Kanal-PWM-/Servotreiber

Kind: authoritative maker documents (Adafruit, the maker of the original board: guide text, product photo and schematic), plus the chip maker's datasheet (NXP) for the limits
Pins: 62; types: power 21, ground 19, signal 18, data 4

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| L6, R6 | GND | Ground of power and signals; must be connected | Masse für Versorgung und Signale; muss angeschlossen sein | ground |
| L5, R5 | OE | Output enable: low = outputs on (pulled low on the board), high = all outputs off | Ausgangsfreigabe: Low = Ausgänge an (auf der Platine auf Low gezogen), High = alle Ausgänge aus | signal |
| L4, R4 | SCL | I2C clock, 3 V or 5 V logic, 10 kΩ pull-up to VCC | I2C-Takt, 3-V- oder 5-V-Logik, 10-kΩ-Pull-up nach VCC | data |
| L3, R3 | SDA | I2C data, 3 V or 5 V logic, 10 kΩ pull-up to VCC | I2C-Daten, 3-V- oder 5-V-Logik, 10-kΩ-Pull-up nach VCC | data |
| L2, R2 | VCC | Logic supply of the chip, 3 to 5 V; sets the level of the PWM outputs | Logikversorgung des Chips, 3 bis 5 V; bestimmt den Pegel der PWM-Ausgänge | power |
| L1, R1 | V+ | Servo supply rail, behind the terminal's reverse-polarity protection; not used by the chip | Servoversorgungsschiene, hinter dem Verpolschutz der Klemme; vom Chip nicht genutzt | power |
| J1.1 | V+ | Screw terminal, servo supply input (5 to 6 V for servos), with reverse-polarity protection | Schraubklemme, Eingang der Servoversorgung (5 bis 6 V für Servos), mit Verpolschutz | power |
| J1.2 | GND | Screw terminal, ground of the servo supply | Schraubklemme, Masse der Servoversorgung | ground |
| P0 to P15 | PWM0 to PWM15 | PWM output of the channel, through 220 Ω; level of VCC | PWM-Ausgang des Kanals, über 220 Ω; Pegel von VCC | signal |
| V0 to V15 | V+ | Servo supply V+ of the channel (middle pin) | Servoversorgung V+ des Kanals (mittlerer Pin) | power |
| G0 to G15 | GND | Ground of the channel (pin at the board edge) | Masse des Kanals (Pin am Platinenrand) | ground |

The right header repeats the left one (the catalog words its functions "same as on the left header").

## View
Written for the board seen from above (component side) with the 2-way screw terminal at the top edge and the 16 outputs along the bottom edge. `board` shape:

- `left` and `right`, top to bottom: GND, OE, SCL, SDA, VCC, V+ (the two 6-pin headers are identical);
- `top`: the screw terminal, V+ on the left and GND on the right, a little left of the centre;
- `inner` block "PWM / V+ / GND": the 16 output columns 0 to 15 from the left in four groups of four, rows from the chip towards the board edge PWM, V+, GND. On the real board this block is the bottom edge; the shape draws it in the middle.

Basis: Adafruit's product photo on the Pinouts page (silk: "GND OE SCL SDA VCC V+" at both ends from the top, "V+" and "GND" beside the terminal holes, channel numbers 0 to 15 over the columns, "PWM", "V+", "GND" beside the three rows, address pads "1+A5 A4 A3 A2 A1 A0+RW" with "I2C Address (Open=0/Closed=1)") and the schematic "PCA9685 rev C" (JP3/JP4: 1 = 5.0V rail, 2 = VCC, 3 = SDA, 4 = SCL, 5 = OE, 6 = GND; J1 pin 1 through Q1 to the 5.0V rail, pin 2 = GND, caption "Reverse voltage protection"; JP1, JP2, JP5, JP6: per channel PWMn through 220 Ω, 5.0V, GND).

## Sources
1. Adafruit, guide "Adafruit PCA9685 16-Channel Servo Driver", page "Pinouts": https://learn.adafruit.com/16-channel-pwm-servo-driver/pinouts with the product photo https://cdn-learn.adafruit.com/assets/assets/000/050/181/original/adafruit_products_815-06.jpg — photo read as an image; text via the fetch tool: "Both sides of the pins are identical!", GND "must be connected", VCC "should be 3 - 5V max!" and feeds the 10K pull-ups, V+ optional servo power that "is not used at all by the chip", 5-6 VDC for servos and up to 12 VDC, connecting VCC to V+ "could damage your board!", SCL and SDA "Can use 3V or 5V logic, and has a weak pullup to VCC", OE "Pulled low by default", "Max current per pin is 25mA.", "There are 220 ohm resistors in series with all PWM Pins.", output logic level the same as VCC, the 2-pin terminal block at the top. Accessed 2026-11-29.
2. Adafruit, same guide, page "Downloads": https://learn.adafruit.com/16-channel-pwm-servo-driver/downloads with the schematic image https://cdn-learn.adafruit.com/assets/assets/000/144/178/original/adafruit_products_schemPWWM.png ("PCA9685 rev C") — schematic read as an image (header and output connectors, pull-ups, J1 with Q1 AOD417, address jumpers SJ_A0 to SJ_A5, chip note "VDD: 2.3-5.5V, IO: 5V Safe, Output: 25mA Each/400mA Total"). Accessed 2026-11-29.
3. Adafruit, same guide, page "Chaining Drivers": https://learn.adafruit.com/16-channel-pwm-servo-driver/chaining-drivers — via the fetch tool: "The I2C base address for each board is 0x40.", the binary address set with the jumpers is added to the base address, examples 0x42 with A1 bridged and 0x44 with A2 bridged, up to 62 drivers. Accessed 2026-11-29.
4. NXP Semiconductors, "PCA9685 16-channel, 12-bit PWM Fm+ I2C-bus LED controller", product data sheet Rev. 4, 16 April 2015: https://www.nxp.com/docs/en/data-sheet/PCA9685.pdf — sections 1 and 2 (supply 2.3 V to 5.5 V, inputs and outputs 5.5 V tolerant, totem pole outputs sink 25 mA and source 10 mA at 5 V, PWM frequency typically 24 Hz to 1526 Hz). Text layer read. Accessed 2026-11-29.

## Cross-check
- The header order of the photo (top to bottom GND, OE, SCL, SDA, VCC, V+) equals the schematic's pins 6 to 1; the numbers L1 to L6 and R1 to R6 are those schematic pin numbers, so 1 is the lowest pad. Which of JP3 and JP4 is the left header is not determined and not needed, since both carry the same nets.
- Terminal: the photo's silk (V+ left, GND right) and the schematic (J1 pin 1 to the V+ rail through Q1, pin 2 ground) agree. The V+ pins of the headers and outputs sit on the rail behind Q1, so only the terminal is protected; this is read from the schematic.
- Supply: Adafruit says 3 to 5 V for VCC, NXP 2.3 to 5.5 V for the chip; both are in the notes. 25 mA per output: Adafruit and NXP agree.

## Choices
- All 48 output pins are listed (P, V and G plus the channel number), because the order of the three pins of a column decides how a servo plug goes on; the pin table gets long in exchange.
- The output block is an `inner` header, the only way the shape can draw three rows; the doc says that it sits at the bottom edge of the real board.
- The terminal is numbered J1.1 and J1.2 after the schematic. Eleven empty positions before it place it a little left of the centre, as in the photo.
- SCL and SDA are `data`, OE and the PWM outputs `signal`.
- The address jumpers are in the notes only.
- Not covered: clone boards (their parts and voltage ratings were not checked), Adafruit's FeatherWing, HAT and Shield versions of the same chip.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| L6 | GND | ground | Adafruit photo, topmost pad of the left header; schematic JP3/JP4 pin 6 |
| L5 | OE | signal | photo, second pad; schematic pin 5; Pinouts page "Pulled low by default" |
| L3 | SDA | data | photo, fourth pad; schematic pin 3 |
| L2 | VCC | power | photo, fifth pad; schematic pin 2; "3 - 5V max" |
| R1 | V+ | power | photo, lowest pad of the right header; schematic pin 1 = 5.0V rail |
| J1.1 | V+ | power | photo, silk V+ at the left terminal hole; schematic J1 pin 1 through Q1 |
| J1.2 | GND | ground | photo, silk GND at the right hole; schematic J1 pin 2 |
| P0 | PWM0 | signal | photo, column 0, row PWM; schematic PWM0 through 220 Ω |
| V15 | V+ | power | photo, column 15, middle row; schematic JP5 pin 2 |
| G15 | GND | ground | photo, column 15, edge row; schematic JP5 pin 3 |

UNVERIFIED: clone boards of this layout (parts, capacitor voltage, whether the reverse-polarity FET is fitted). The value of the pull-down at OE was not read.
