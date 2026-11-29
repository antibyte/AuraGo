# tb6612fng_module — TB6612FNG motor driver module / TB6612FNG-Motortreibermodul

Kind: authoritative maker documents (SparkFun and Pololu, each for its own board), plus the chip maker's datasheet (Toshiba) for the limits
Pins: 16 per variant; types: power 2, ground 3, signal 11 (both variants)

## Pins
| No. | SparkFun layout (ROB-14451) | Pololu layout (item 713) |
| --- | --- | --- |
| L1 | VM (power) | GND (ground) |
| L2 | VCC (power) | VCC (power) |
| L3 | GND (ground) | AO1 (signal) |
| L4 | AO1 (signal, silk A01) | AO2 (signal) |
| L5 | AO2 (signal, silk A02) | BO2 (signal) |
| L6 | BO2 (signal, silk B02) | BO1 (signal) |
| L7 | BO1 (signal, silk B01) | VMOT (power) |
| L8 | GND (ground) | GND (ground) |
| R1 | PWMA (signal) | PWMA (signal) |
| R2 | AIN2 (signal, silk AI2) | AIN2 (signal) |
| R3 | AIN1 (signal, silk AI1) | AIN1 (signal) |
| R4 | STBY (signal) | STBY (signal) |
| R5 | BIN1 (signal, silk BI1) | BIN1 (signal) |
| R6 | BIN2 (signal, silk BI2) | BIN2 (signal) |
| R7 | PWMB (signal) | PWMB (signal) |
| R8 | GND (ground) | GND (ground) |

The function texts (English and German) are in the catalog entry.

## View
Written for the board seen from above (chip side) with the power and motor pins in the left column and the control pins in the right column: `board` shape, `left` = L1 to L8, `right` = R1 to R8, both from the top. The boards print names only; L and R with a running number are this catalog's.

Basis:
- SparkFun: product photo of ROB-14451 from the chip side (silk left column VM, VCC, GND, A01, A02, B02, B01, GND; right column PWMA, AI2, AI1, STBY, BI1, BI2, PWMB, GND) and the schematic v11 (JP1: 8 VM, 7 VCC, 6 GND, 5 A01, 4 A02, 3 B02, 2 B01, 1 GND; JP2: 1 PWMA, 2 AIN2, 3 AIN1, 4 STBY, 5 BIN1, 6 BIN2, 7 PWMB, 8 GND; "VMAX=15V, VCC=2.7-5.5V").
- Pololu: minimal wiring diagram, a photo from the chip side with labels: left GND, VCC, AO1, AO2, BO2, BO1, VMOT, GND; right PWMA, AIN2, AIN1, STBY (with overbar), BIN1, BIN2, PWMB, GND.

## Sources
1. Toshiba, "TB6612FNG Driver IC for Dual DC motor", datasheet, page date 2026-05-13: https://toshiba.semicon-storage.com/info/TB6612FNG_datasheet_en_20141001.pdf?did=10660&prodName=TB6612FNG — page 1 (VM = 15 V max, IOUT = 1.2 A average / 3.2 A peak, standby system), absolute maximum ratings (VM 15 V, VCC 6 V, IOUT 1.2 A, peak 2 A at 20 ms continuous pulse and 3.2 A at 10 ms single pulse), operating range (VCC 2.7 / 3 / 5.5 V, VM 2.5 / 5 / 13.5 V, fPWM 100 kHz), electrical characteristics (control and standby input VIH = VCC × 0.7 to VCC + 0.2 V, VIL -0.2 V to VCC × 0.3). Text layer read. Accessed 2026-11-29.
2. SparkFun, "SparkFun Motor Driver - Dual TB6612FNG (1A)", ROB-14451: product page https://www.sparkfun.com/sparkfun-motor-driver-dual-tb6612fng-1a.html, photo https://www.sparkfun.com/media/catalog/product/1/4/14451-01.jpg, schematic https://cdn.sparkfun.com/assets/b/0/f/7/4/SparkFun_Motor_Driver-TB6612FNG_v11c.pdf — photo and schematic read as images; page text via the fetch tool (1.2 A per channel, 3.2 A peak, VM 15 V max, VCC 2.7 to 5.5 V, STBY must be pulled high, PWM up to 100 kHz). The hookup guide on learn.sparkfun.com answered 403 and was not read. Accessed 2026-11-29.
3. Pololu, "TB6612FNG Dual Motor Driver Carrier" (item 713): https://www.pololu.com/product/713 and the figure "Minimal wiring diagram for connecting a microcontroller to a TB6612FNG dual motor driver carrier", https://a.pololu-files.com/picture/0J12386.600.jpg — figure read as an image (motor power 4.5 to 13.5 V, logic power 2.7 to 5.5 V); page text via the fetch tool: VMOT 4.5 to 13.5 V recommended, VCC 2.7 to 5.5 V, reverse protection on the motor supply and none on VCC, 1 A continuous and 3 A peak per channel, STBY pulled low and to be driven high, control inputs pulled low, PWM up to 100 kHz. Accessed 2026-11-29.

## Cross-check
- The control column is identical on both boards. The power column differs: SparkFun VM, VCC, GND, AO1, AO2, BO2, BO1, GND; Pololu GND, VCC, AO1, AO2, BO2, BO1, VMOT, GND. This is the item's warning.
- SparkFun's photo and schematic agree pin for pin; the silk uses a zero in A01 to B02 and the short forms AI1, AI2, BI1, BI2, the schematic and Toshiba use AIN1 and so on. The catalog names follow Toshiba and name the silk form in the function text.
- Ratings: Toshiba 1.2 A average and 3.2 A peak; SparkFun repeats these, Pololu gives 1 A continuous and 3 A peak for its carrier. Both are in the notes.

## Choices
- One item with the two maker layouts as `variants`; numbers L1 to L8 and R1 to R8 so that both share one set.
- The id says "module" as given in the task; the name does not single out one maker because both layouts are documented.
- Motor outputs are `signal`, as in `l293d`.
- Not covered: unbranded TB6612FNG boards (no vendor document showing their pin order was found; they are said to copy one of the two layouts, which was not verified), Adafruit's and DFRobot's boards, which have other outlines.

## Spot-check
| Variant | No. | Name | Type | Reference |
| --- | --- | --- | --- | --- |
| sparkfun | L1 | VM | power | SparkFun schematic v11, JP1 pin 8; photo silk VM |
| sparkfun | L3 | GND | ground | schematic JP1 pin 6; photo silk GND |
| sparkfun | L7 | BO1 | signal | schematic JP1 pin 2 "B01"; photo silk B01 |
| sparkfun | R4 | STBY | signal | schematic JP2 pin 4; photo silk STBY |
| pololu | L1 | GND | ground | Pololu wiring diagram, left column, first pin |
| pololu | L7 | VMOT | power | same, seventh pin |
| pololu | L3 | AO1 | signal | same, third pin |
| pololu | R4 | STBY | signal | same, right column, fourth pin |

UNVERIFIED: the pin order of unbranded boards. SparkFun's hookup guide could not be opened (403); the SparkFun variant rests on the schematic and the product photo.
