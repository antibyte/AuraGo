# hc_sr501 — HC-SR501 PIR motion sensor (3-pin) / HC-SR501 PIR-Bewegungsmelder (3-polig)

Kind: cross-checked reproductions (three independent vendor documents). No document of the module's original maker exists that I could find.
Pins: 3; types: power 1, ground 1, signal 1

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| VCC | VCC | Supply 5 to 20 V DC | Versorgung 5 bis 20 V DC | power |
| OUT | OUT | Output: high (3.3 V) while motion is detected, low otherwise | Ausgang: high (3,3 V) solange Bewegung erkannt wird, sonst low | signal |
| GND | GND | Ground | Masse | ground |

The pins are named by their signals (the documents print no numbers that agree: Last Minute Engineers counts 1 GND, 2 OUT, 3 VCC from the lens side).

## View
Written for the module seen from the component side (the side with the two trimmers, the jumper and the header), header at the bottom edge: VCC, OUT, GND from left to right. `drawn: plug`.

Basis:
- Handson Technology, figure in "HC-SR501 Pin Outs and Controls": component side, header at the bottom edge, arrows "Power", "Output", "Ground" from left to right; "Time Delay Adjust" trimmer at the top left, "Sensitivity Adjust" trimmer at the top right, "Trigger Selection Jumper" at the upper right edge.
- Joy-IT manual, connection figure: the same side (two trimmers at the top, jumper at the right), header at the bottom with the labels VCC, DATA, GND from left to right, wired to 5V, pin 7 and GND of an Arduino.
- Last Minute Engineers, figure "PIR Sensor Pinout": the lens side with the pins down: 1 GND (left), 2 OUT, 3 VCC (right), which is the mirror image and therefore agrees.

The other view (mirror) is the lens side: GND, OUT, VCC from left to right.

## Sources
1. Handson Technology, "HC-SR501 Passive Infrared (PIR) Motion Sensor", user guide, SKU SSR1005, https://handsontec.com/dataspecs/sensor/PIR%20SR501%20Motion%20Sensor.pdf — brief data (operating voltage 5 to 20 V DC, TTL output 3.3 V / 0 V, delay time 0.3 to 5 min, "L = Disable repeat trigger; H = enable repeat trigger"), "HC-SR501 Pin Outs and Controls" (figure and table: time delay 5 seconds to 5 minutes, sensitivity 3 to 7 metres, power supply pin 5 to 20 VDC, output high is 3.3 V), "nearly a minute to initialize". Text extracted, figure viewed. Accessed 2026-11-29.
2. Joy-IT (SIMAC Electronics GmbH), "SEN-HC-SR501" manual of 2024-04-16, https://www.joy-it.net/files/files/Produkte/SEN-HC-SR501/SEN-HC-SR501_Manual_2024-04-16.pdf, and datasheet published 23.09.2020, https://www.joy-it.net/files/files/Produkte/SEN-HC-SR501/SEN-HC-SR501-Datasheet-23.09.2020.pdf — manual: section 2 (sensitivity "will be lower if you turn the potentiometer clockwise", hold time longer clockwise, jumper on the back, default multiple detection), connection table VCC, DATA, GND and the connection figure; datasheet: supply voltage 5 V DC, logic level 3 V. Text extracted, figure viewed. Accessed 2026-11-29.
3. Last Minute Engineers, HC-SR501 PIR sensor tutorial, https://lastminuteengineers.com/pir-sensor-arduino-tutorial/ and its figure https://lastminuteengineers.com/wp-content/uploads/arduino/Passive-Infrared-PIR-Sensor-Pinout-Diagram.png — pinout, 4.5 to 20 V (typically 5 V), built-in 3.3 V regulator, "3.3V TTL logic output", jumper L (single trigger) and H (multiple trigger), trimmers (clockwise increases sensitivity; delay 1 second to 3 minutes), warm-up 30 to 60 seconds. Text read, figure viewed. Accessed 2026-11-29.

Not opened: the widely copied sheet 31227sc.pdf at mpja.com (HTTP 404).

## Cross-check
All three agree on the three pins and their order (two from the component side, one mirrored from the lens side) and on the 3.3 V output. Differences: supply 5 to 20 V (Handson), 4.5 to 20 V (Last Minute Engineers), 5 V (Joy-IT); delay range 3 or 5 s to 5 min (Handson) against 1 s to 3 min (Last Minute Engineers). The direction of the sensitivity trimmer is stated in opposite ways by Joy-IT and Last Minute Engineers, so the catalog gives no direction. The positions of the trimmers and the jumper rest on Handson's figure, which Joy-IT's drawing matches.

## Choices
- One `rows` row, `drawn: plug`, component-side view, because that is the side of the header and of the controls; the lens side is the generated mirror and the caption says so.
- OUT is `signal`.
- Not covered: the HC-SR505 and AM312 mini sensors and boards with solder pads instead of the jumper.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| VCC | VCC | power | Handson figure, "Power" at the left of the header; Joy-IT figure, "VCC" left; Last Minute Engineers figure (lens side), 3 VCC at the right |
| OUT | OUT | signal | Handson figure, "Output" in the middle, "High is 3.3V"; Joy-IT "DATA"; Last Minute Engineers 2 OUT |
| GND | GND | ground | Handson figure, "Ground" at the right; Joy-IT "GND" right; Last Minute Engineers (lens side) 1 GND at the left |

UNVERIFIED: no document of the module's maker. The trimmer direction and the exact delay range differ between sources and are not stated as facts. Clones may place the controls differently.
