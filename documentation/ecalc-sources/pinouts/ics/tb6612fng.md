# tb6612fng — TB6612FNG dual motor driver (SSOP-24) / TB6612FNG Doppel-Motortreiber (SSOP-24)

Kind: maker document, read in two copies on distributor hosts (Toshiba's own server refused: Access Denied). Part: TB6612FNG, SSOP24 (0.65 mm pitch).
Pins: 24; types: power 4, ground 5, signal 15

## Pins
Names are Toshiba's. Types: motor outputs and control inputs `signal` (as the outputs and inputs of `l293d`), VM1 to VM3 and VCC `power`, GND and the four PGND pins `ground`. The functions were read from the rendered Pin Functions table (the text layer shifts its function column); they agree with the names in the Block Diagram.

| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | `AO1` | Motor output A1 of channel A (the datasheet lists it under two pins) | Motorausgang A1 von Kanal A (das Datenblatt führt ihn unter zwei Pins) | signal |
| 2 | `AO1` | Motor output A1 of channel A (the datasheet lists it under two pins) | Motorausgang A1 von Kanal A (das Datenblatt führt ihn unter zwei Pins) | signal |
| 3 | `PGND1` | Power ground of channel A | Leistungsmasse von Kanal A | ground |
| 4 | `PGND1` | Power ground of channel A | Leistungsmasse von Kanal A | ground |
| 5 | `AO2` | Motor output A2 of channel A (the datasheet lists it under two pins) | Motorausgang A2 von Kanal A (das Datenblatt führt ihn unter zwei Pins) | signal |
| 6 | `AO2` | Motor output A2 of channel A (the datasheet lists it under two pins) | Motorausgang A2 von Kanal A (das Datenblatt führt ihn unter zwei Pins) | signal |
| 7 | `BO2` | Motor output B2 of channel B (the datasheet lists it under two pins) | Motorausgang B2 von Kanal B (das Datenblatt führt ihn unter zwei Pins) | signal |
| 8 | `BO2` | Motor output B2 of channel B (the datasheet lists it under two pins) | Motorausgang B2 von Kanal B (das Datenblatt führt ihn unter zwei Pins) | signal |
| 9 | `PGND2` | Power ground of channel B | Leistungsmasse von Kanal B | ground |
| 10 | `PGND2` | Power ground of channel B | Leistungsmasse von Kanal B | ground |
| 11 | `BO1` | Motor output B1 of channel B (the datasheet lists it under two pins) | Motorausgang B1 von Kanal B (das Datenblatt führt ihn unter zwei Pins) | signal |
| 12 | `BO1` | Motor output B1 of channel B (the datasheet lists it under two pins) | Motorausgang B1 von Kanal B (das Datenblatt führt ihn unter zwei Pins) | signal |
| 13 | `VM2` | Motor supply, 2.5 V to 13.5 V | Motorversorgung, 2,5 V bis 13,5 V | power |
| 14 | `VM3` | Motor supply, 2.5 V to 13.5 V | Motorversorgung, 2,5 V bis 13,5 V | power |
| 15 | `PWMB` | Channel B PWM input; 200 kΩ pull-down inside | Kanal-B-PWM-Eingang; interner 200-kΩ-Pull-down | signal |
| 16 | `BIN2` | Channel B input 2; 200 kΩ pull-down inside | Kanal-B-Eingang 2; interner 200-kΩ-Pull-down | signal |
| 17 | `BIN1` | Channel B input 1; 200 kΩ pull-down inside | Kanal-B-Eingang 1; interner 200-kΩ-Pull-down | signal |
| 18 | `GND` | Small-signal ground | Masse der Steuerlogik | ground |
| 19 | `STBY` | Standby input: low = standby (outputs off); 200 kΩ pull-down inside | Standby-Eingang: low = Standby (Ausgänge aus); interner 200-kΩ-Pull-down | signal |
| 20 | `VCC` | Small-signal supply, 2.7 V to 5.5 V | Versorgung der Steuerlogik, 2,7 V bis 5,5 V | power |
| 21 | `AIN1` | Channel A input 1; 200 kΩ pull-down inside | Kanal-A-Eingang 1; interner 200-kΩ-Pull-down | signal |
| 22 | `AIN2` | Channel A input 2; 200 kΩ pull-down inside | Kanal-A-Eingang 2; interner 200-kΩ-Pull-down | signal |
| 23 | `PWMA` | Channel A PWM input; 200 kΩ pull-down inside | Kanal-A-PWM-Eingang; interner 200-kΩ-Pull-down | signal |
| 24 | `VM1` | Motor supply, 2.5 V to 13.5 V | Motorversorgung, 2,5 V bis 13,5 V | power |

Pin note 19: With the internal pull-down the driver stays in standby until this pin is driven high. / Durch den internen Pull-down bleibt der Treiber im Standby, bis dieser Pin auf high gelegt wird.

## View
Shape `dip`, 24 pins, numbers as in the datasheet. Basis: the Block Diagram on page 2 of the Pololu copy prints the numbers 24 to 13 over the pin names VM1, PWMA, AIN2, AIN1, Vcc, STBY, GND, BIN1, BIN2, PWMB, VM3, VM2 and 1 to 12 under AO1, AO1, PGND1, PGND1, AO2, AO2, BO2, BO2, PGND2, PGND2, BO1, BO1. That is one continuous counter-clockwise numbering of a 12 + 12 package, drawn here with pin 1 top left, as for every dual in-line item. I rendered page 2 to an image and looked at it: the block diagram draws the package outline with a notch on its left edge, pins 1 to 12 left to right along the bottom and 13 to 24 right to left along the top, and the Pin Functions table beside it lists the same 24 numbers and names (the function column is a clean table in the image). The figure has no caption "top view"; the counter-clockwise run of the numbers is the standard top-view numbering.

## Sources
1. Toshiba, TB6612FNG "Driver IC for Dual DC motor" datasheet, copy dated 2008-05-09, hosted by Pololu: https://www.pololu.com/file/0J86/tb6612fng.pdf. Read: page 1 features; page 2 Block Diagram (pin numbers over the names) and Pin Functions; page 3 Absolute Maximum Ratings and Operating Range (VCC 2.7 V to 5.5 V, VM 2.5 V to 13.5 V); page 4 H-SW Control Function; page 5 Electrical Characteristics (input VIH VCC x 0.7). Text layer via pdftotext -layout; page 2 rendered to an image. Accessed 2026-11-29.
2. Same document, copy dated 2012-11-01, hosted by Adafruit: https://www.adafruit.com/datasheets/TB6612FNG_datasheet_en_20121101.pdf. Pin Functions table (names with numbers 1 to 24) and Operating Range read from the text layer. Accessed 2026-11-29.
3. A third copy (SparkFun, 2007-06-30) has an unreadable text layer and was not used. Toshiba's own address (toshiba.semicon-storage.com) answered Access Denied.

## Cross-check
The two copies agree on all 24 pin names and numbers and on the operating ranges.

## Choices
- Shape `dip`, 24 pins; SSOP24 is drawn as a dual in-line package.
- Two pins per output and per power ground, as the table lists them; they are not merged.
- Mode summary in the item notes from the H-SW Control Function table (page 4), read from the text layer whose columns are partly scrambled: short brake (1/1), stop (0/0) and standby (STBY low) are clear; which of the mixed combinations is CW is left out. That page was not rendered.
- Output current in the notes is from the Absolute Maximum Ratings (page 3): IOUT 1.2 A per channel; IOUT (peak) 2 A at tw = 20 ms continuous pulse, duty 20 % or less; IOUT (peak) 3.2 A at tw = 10 ms single pulse. The ratings table's text layer is scrambled; the pairing of values and conditions follows the datasheet's table and the page 1 feature "1.2 A (ave)/3.2 A (peak)". The earlier unconditioned "1.2 A average and 3.2 A peak" was replaced.
- The remark that both pins of an output carry the same signal follows from the table listing them under one name.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| 1 | `AO1` | signal | Toshiba TB6612FNG datasheet (2008-05-09 copy, host www.pololu.com), Block Diagram (page 2) and Pin Functions table (page 2); 2012-11-01 copy (host www.adafruit.com) Pin Functions table |
| 3 | `PGND1` | ground | Toshiba TB6612FNG datasheet (2008-05-09 copy, host www.pololu.com), Block Diagram (page 2) and Pin Functions table (page 2); 2012-11-01 copy (host www.adafruit.com) Pin Functions table |
| 13 | `VM2` | power | Toshiba TB6612FNG datasheet (2008-05-09 copy, host www.pololu.com), Block Diagram (page 2) and Pin Functions table (page 2); 2012-11-01 copy (host www.adafruit.com) Pin Functions table |
| 14 | `VM3` | power | Toshiba TB6612FNG datasheet (2008-05-09 copy, host www.pololu.com), Block Diagram (page 2) and Pin Functions table (page 2); 2012-11-01 copy (host www.adafruit.com) Pin Functions table |
| 15 | `PWMB` | signal | Toshiba TB6612FNG datasheet (2008-05-09 copy, host www.pololu.com), Block Diagram (page 2) and Pin Functions table (page 2); 2012-11-01 copy (host www.adafruit.com) Pin Functions table |
| 18 | `GND` | ground | Toshiba TB6612FNG datasheet (2008-05-09 copy, host www.pololu.com), Block Diagram (page 2) and Pin Functions table (page 2); 2012-11-01 copy (host www.adafruit.com) Pin Functions table |
| 19 | `STBY` | signal | Toshiba TB6612FNG datasheet (2008-05-09 copy, host www.pololu.com), Block Diagram (page 2) and Pin Functions table (page 2); 2012-11-01 copy (host www.adafruit.com) Pin Functions table |
| 20 | `VCC` | power | Toshiba TB6612FNG datasheet (2008-05-09 copy, host www.pololu.com), Block Diagram (page 2) and Pin Functions table (page 2); 2012-11-01 copy (host www.adafruit.com) Pin Functions table |
| 21 | `AIN1` | signal | Toshiba TB6612FNG datasheet (2008-05-09 copy, host www.pololu.com), Block Diagram (page 2) and Pin Functions table (page 2); 2012-11-01 copy (host www.adafruit.com) Pin Functions table |
| 24 | `VM1` | power | Toshiba TB6612FNG datasheet (2008-05-09 copy, host www.pololu.com), Block Diagram (page 2) and Pin Functions table (page 2); 2012-11-01 copy (host www.adafruit.com) Pin Functions table |

Counts for the vector: power 4, ground 5, signal 15.

UNVERIFIED: that the block diagram is a top view is inferred from the counter-clockwise numbering (no caption); the Toshiba server itself was not reachable, so only copies on Pololu and Adafruit were read.
