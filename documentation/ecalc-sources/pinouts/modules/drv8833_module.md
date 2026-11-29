# drv8833_module — DRV8833 motor driver module (Pololu) / DRV8833-Motortreibermodul (Pololu)

Kind: authoritative maker document (Pololu, for its own carrier), plus the chip maker's datasheet (TI) for the chip's current rating
Pins: 16; types: power 2, ground 2, signal 12

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| L1 | GND | Ground of the motor supply and reference of the control signals | Masse der Motorversorgung und Bezug der Steuersignale | ground |
| L2 | VMM | Motor supply behind the reverse-protection FET; meant as an output | Motorversorgung hinter dem Verpolschutz-FET; als Ausgang gedacht | power |
| L3 | BIN1 | Logic input of motor channel B, PWM capable; low when open | Logikeingang von Motorkanal B, PWM-fähig; offen gelassen low | signal |
| L4 | BIN2 | Logic input of motor channel B, PWM capable; low when open | Logikeingang von Motorkanal B, PWM-fähig; offen gelassen low | signal |
| L5 | AIN2 | Logic input of motor channel A, PWM capable; low when open | Logikeingang von Motorkanal A, PWM-fähig; offen gelassen low | signal |
| L6 | AIN1 | Logic input of motor channel A, PWM capable; low when open | Logikeingang von Motorkanal A, PWM-fähig; offen gelassen low | signal |
| L7 | nSLEEP | Sleep input: low = sleep mode; high when open (silk screen SLP) | Sleep-Eingang: Low = Schlafmodus; offen gelassen high (Aufdruck SLP) | signal |
| L8 | nFAULT | Fault output: low on over-current, over-temperature or under-voltage, floating otherwise (silk screen FLT) | Fehlerausgang: Low bei Überstrom, Übertemperatur oder Unterspannung, sonst offen (Aufdruck FLT) | signal |
| R1 | GND | Ground of the motor supply and reference of the control signals | Masse der Motorversorgung und Bezug der Steuersignale | ground |
| R2 | VIN | Motor supply input, 2.7 to 10.8 V, reverse-polarity protected | Eingang der Motorversorgung, 2,7 bis 10,8 V, verpolgeschützt | power |
| R3 | BOUT1 | Motor B, half-bridge 1 output | Motor B, Ausgang der Halbbrücke 1 | signal |
| R4 | BOUT2 | Motor B, half-bridge 2 output | Motor B, Ausgang der Halbbrücke 2 | signal |
| R5 | AOUT2 | Motor A, half-bridge 2 output | Motor A, Ausgang der Halbbrücke 2 | signal |
| R6 | AOUT1 | Motor A, half-bridge 1 output | Motor A, Ausgang der Halbbrücke 1 | signal |
| R7 | AISEN | Current-sense pin of motor A; tied to ground on the board by default | Strommess-Pin von Motor A; auf der Platine standardmäßig an Masse | signal |
| R8 | BISEN | Current-sense pin of motor B; tied to ground on the board by default | Strommess-Pin von Motor B; auf der Platine standardmäßig an Masse | signal |

## View
Written for the carrier seen from above (chip side) as Pololu's labelled picture shows it, the two GND pins at the top: `board` shape, `left` = L1 to L8, `right` = R1 to R8, both from the top. The board prints names only; L and R with a running number are this catalog's.

Basis: Pololu's labelled picture of the board (left column GND, VMM, BIN1, BIN2, AIN2, AIN1, nSLEEP, nFAULT; right column GND, VIN, BOUT1, BOUT2, AOUT2, AOUT1, AISEN, BISEN) and the minimal wiring diagram, which shows the same board in the same orientation with the same labels.

## Sources
1. Pololu, "DRV8833 Dual Motor Driver Carrier" (item 2130): https://www.pololu.com/product/2130 with the labelled picture https://a.pololu-files.com/picture/0J3866.600.png and the figure "Minimal wiring diagram for connecting a microcontroller to a DRV8833 dual motor driver carrier", https://a.pololu-files.com/picture/0J3867.600.png — both figures read as images; pinout table via the fetch tool: VIN "Reverse-protected 2.7 V to 10.8 V motor power supply connection", VMM access to the supply after the reverse-voltage protection MOSFET, "generally intended as an output, but it can also be used to supply board power", GND, AOUT1/AOUT2/BOUT1/BOUT2 half-bridge outputs, AISEN/BISEN "connected to ground and does not function by default", AIN1/AIN2/BIN1/BIN2 default LOW, "PWM can be applied to this pin", nSLEEP default HIGH, "Labeled SLP on the board silkscreen", nFAULT default FLOAT, driven low on over-current, over-temperature or under-voltage, "Labeled FLT"; operating voltage 2.7 to 10.8 V, "1.2 A continuous (2 A peak) per motor", "Inputs are 3V- and 5V-compatible". Accessed 2026-11-29.
2. Texas Instruments, "DRV8833 Dual H-Bridge Motor Driver", SLVSAR1E, January 2011, revised July 2015: https://www.ti.com/lit/ds/symlink/drv8833.pdf — page 1 (output current at VM = 5 V, 25 °C: 1.5-A RMS, 2-A peak per H-bridge in the PWP and RTY packages; supply range 2.7 to 10.8 V). Text layer read. Accessed 2026-11-29.

## Cross-check
- Pololu's picture, wiring diagram and pin table name the same 16 pins; the two figures agree position by position.
- Supply range: Pololu and TI agree (2.7 to 10.8 V). Current: TI 1.5 A RMS and 2 A peak per bridge for the chip, Pololu 1.2 A continuous and 2 A peak per motor for the carrier; both are in the notes.

## Choices
- `board` with two columns of eight, numbers L1 to L8 and R1 to R8 from the top.
- Names follow Pololu's figures (nSLEEP, nFAULT); the silk forms SLP and FLT are in the function text.
- AISEN and BISEN are `signal` although the board ties them to ground by default: they are sense pins that a modification turns into inputs, and marking them as ground would invite using them as ground pins.
- The name carries "(Pololu)" because the drawing is valid for this maker's board only.
- Not covered: the cheap DRV8833 boards of other makers, whose outline and pin order differ and for which no two agreeing vendor documents were read; Adafruit's DRV8833 breakout; the current-limiting modification.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| L1 | GND | ground | Pololu labelled picture, left column, first pin |
| L2 | VMM | power | same, second pin; pinout table VMM |
| L7 | nSLEEP | signal | same, seventh pin; table: default HIGH, silk SLP |
| R2 | VIN | power | same, right column, second pin; table: 2.7 V to 10.8 V, reverse-protected |
| R3 | BOUT1 | signal | same, third pin; table: motor B half-bridge 1 output |
| R8 | BISEN | signal | same, last pin; table: connected to ground by default |

UNVERIFIED: boards of other makers with the DRV8833. TI's input thresholds were not read from the table (the text layer of that page is garbled), so the notes quote Pololu for the logic levels.
