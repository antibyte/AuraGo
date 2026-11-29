# l9110s_module — L9110S motor driver module / L9110S-Motortreibermodul

Kind: cross-checked reproductions for the board (two independent vendor documents agree; no maker document exists), plus the chip maker's datasheet (ASIC) for the signals and limits
Pins: 10; types: power 1, ground 1, signal 8

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| B-IA | B-IA | Motor B, input A (IA of the chip for motor B) | Motor B, Eingang A (IA des Chips für Motor B) | signal |
| B-IB | B-IB | Motor B, input B (IB of the chip for motor B) | Motor B, Eingang B (IB des Chips für Motor B) | signal |
| GND | GND | Ground | Masse | ground |
| VCC | VCC | Supply of chips and motors, 2.5 to 12 V | Versorgung von Chips und Motoren, 2,5 bis 12 V | power |
| A-IA | A-IA | Motor A, input A (IA of the chip for motor A) | Motor A, Eingang A (IA des Chips für Motor A) | signal |
| A-IB | A-IB | Motor A, input B (IB of the chip for motor A) | Motor A, Eingang B (IB des Chips für Motor A) | signal |
| B.OB | OB | Terminal MOTOR B, output OB | Klemme MOTOR B, Ausgang OB | signal |
| B.OA | OA | Terminal MOTOR B, output OA | Klemme MOTOR B, Ausgang OA | signal |
| A.OB | OB | Terminal MOTOR A, output OB | Klemme MOTOR A, Ausgang OB | signal |
| A.OA | OA | Terminal MOTOR A, output OA | Klemme MOTOR A, Ausgang OA | signal |

The board prints names, no numbers. The header pins are named by their labels; the four screws are numbered by motor (B, A) and chip output (OB, OA).

## View
Written for the board seen from above (component side) with the 6-pin header at the left edge and the two 2-way screw terminals at the right edge: `board` shape, `left` from the top B-IA, B-IB, GND, VCC, A-IA, A-IB; `right` from the top the terminal MOTOR B (OB, OA) and the terminal MOTOR A (OB, OA), shifted down by one position so that the four screws stand in the middle of the edge.

Basis:
- SunFounder, labelled photo of the module from above in this orientation: header labels from the top B-IA, B-IB, GND, VCC, A-IA, A-IB (board silk "B-1A B-1B GND VCC A-1A A-1B"), the chips marked "L9110S (B)" at the top and "L9110S (A)" at the bottom, terminal silk "MOTOR B" above "MOTOR A", screws labelled from the top OB (B), OA (B), OB (A), OA (A).
- Electrokit data sheet, section "Pin Configuration": photo with the header pins numbered 1 to 6 starting at the end on the MOTOR B side, and the list 1 B-IA "Motor B Input A", 2 B-IB, 3 GND, 4 VCC "2.5V-12V DC", 5 A-IA, 6 A-IB.

## Sources
1. ASIC (Http://www.asic.net.cn, Shenzhen), "L9110 Motor control driver chip", datasheet, 2 pages, English, copy hosted by Elecrow: https://www.elecrow.com/download/datasheet-l9110.pdf — page 1 (supply 2.5V-12V, 800 mA continuous output per channel, peak 1.5 to 2.0 A, TTL/CMOS compatible inputs, built-in clamp diodes; pin definitions 1 OA, 2 VCC, 3 VCC, 4 OB, 5 GND, 6 IA, 7 IB, 8 GND; test conditions Vcc = 9 V, Iout = 750 mA: input high 2.5 / 5.0 / 9.0 V, input low 0 / 0.5 / 0.7 V), page 2 (logical relationship IA, IB to OA, OB: H L = H L, L H = L H, L L = L L, H H = L L). Text layer read. Accessed 2026-11-29.
2. SunFounder, component documentation "L9110 Motor Driver Module" (3 in 1 kit): https://docs.sunfounder.com/projects/3in1-kit-v2/en/latest/components/component_l9110_module.html with the photo .../_images/l9110_module.jpg — photo read as an image; page text via the fetch tool: input pins for motor B and motor A, output pins of each motor, "Power input pin (2.5V-12V)", 800 mA per channel, works with 3.3 V and 5 V microcontrollers. Accessed 2026-11-29.
3. Electrokit, "L9110 2-Channel Motor Driver", technical data sheet for item 41035908, 5 pages: https://www.electrokit.com/upload/quick/6c/36/0143_41035908-tds.pdf — pages 1 and 2 rendered and read: two L9110 chips, 800 mA continuous each, input voltage 2.5-12V DC, usable with 3.3 V and 5 V microcontrollers, a PWM signal for the speed and a digital output for the direction, pin configuration. Accessed 2026-11-29.

## Cross-check
- Header order: sources 2 and 3 agree (B-IA, B-IB, GND, VCC, A-IA, A-IB, the B end on the side of the MOTOR B terminal).
- Supply and current: sources 1, 2 and 3 agree (2.5 to 12 V, 800 mA per channel).
- Which screw is OA and which OB: source 2 only. The catalog note says so.
- Stop behaviour: the chip maker's table gives both outputs low for both input combinations with equal levels; SunFounder's page calls one of them "brake" and the other "stop". The catalog follows the chip maker.
- Source 3's list prints "A-IB: Motor B Input B" for pin 6, an obvious slip for motor A.

## Choices
- `board` shape in SunFounder's orientation; the header names use the letter form (B-IA) of both documents, and the notes mention the silk form with a figure one.
- Motor outputs are `signal`, as in `l293d`.
- The input thresholds are quoted with the chip maker's test condition (9 V supply).
- Not covered: the 4-channel L9110S boards, the fan module with one L9110, the bare chip (DIP-8, SOP-8).

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| B-IA | B-IA | signal | SunFounder photo, topmost header pin; Electrokit pin 1 "B-IA: Motor B Input A" |
| GND | GND | ground | SunFounder photo, third pin; Electrokit pin 3 |
| VCC | VCC | power | SunFounder photo, fourth pin; Electrokit pin 4 "VCC: 2.5V-12V DC"; ASIC supply 2.5V-12V |
| A-IB | A-IB | signal | SunFounder photo, lowest pin; Electrokit pin 6 |
| B.OB | OB | signal | SunFounder photo, top screw of MOTOR B, "OB (B)"; ASIC pin 4 OB |
| A.OA | OA | signal | SunFounder photo, bottom screw of MOTOR A, "OA (A)"; ASIC pin 1 OA |

UNVERIFIED: no document of the board's maker exists. The assignment of OA and OB to the two screws of each terminal rests on SunFounder alone. Pull-up or pull-down resistors at the inputs were not read from a schematic.
