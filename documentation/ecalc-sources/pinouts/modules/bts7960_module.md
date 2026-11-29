# bts7960_module — BTS7960 motor driver module (IBT-2) / BTS7960-Motortreibermodul (IBT-2)

Kind: cross-checked reproductions for the board (two independent vendor documents agree; no maker document exists), plus the chip maker's datasheet (Infineon) for the limits
Pins: 12; types: power 2, ground 2, signal 8

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | RPWM | Forward level or PWM signal, active high | Vorwärts-Pegel oder PWM-Signal, aktiv high | signal |
| 2 | LPWM | Reverse level or PWM signal, active high | Rückwärts-Pegel oder PWM-Signal, aktiv high | signal |
| 3 | R_EN | Forward drive enable, active high; low disables | Freigabe Vorwärtstreiber, aktiv high; Low sperrt | signal |
| 4 | L_EN | Reverse drive enable, active high; low disables | Freigabe Rückwärtstreiber, aktiv high; Low sperrt | signal |
| 5 | R_IS | Forward drive: current-sense and fault output | Vorwärtstreiber: Strommess- und Fehlerausgang | signal |
| 6 | L_IS | Reverse drive: current-sense and fault output | Rückwärtstreiber: Strommess- und Fehlerausgang | signal |
| 7 | VCC | 5 V supply of the logic side, from the controller | 5-V-Versorgung der Logikseite, vom Controller | power |
| 8 | GND | Ground of the controller | Masse des Controllers | ground |
| M- | M- | Motor output - | Motorausgang - | signal |
| M+ | M+ | Motor output + | Motorausgang + | signal |
| B+ | B+ | Positive motor supply, 6 to 27 V | Motorversorgung plus, 6 bis 27 V | power |
| B- | B- | Negative motor supply, ground | Motorversorgung minus, Masse | ground |

Header numbers 1 to 8 are Handson Technology's, and the board prints "1 2" and "7 8" at the two ends of the header.

## View
Written for the board seen from the component side (the two BTS7960 chips and the logic IC facing the viewer, the heat sink underneath) with the 4-way screw terminal at the left edge and the 2 × 4 header at the right edge. `board` shape:

- `left`, top to bottom: M-, M+, B+, B- (the electrolytic capacitor stands next to B-);
- `inner` block "Control": rows 1 2 / 3 4 / 5 6 / 7 8 from the top, odd pins in the left column (towards the chips), even pins in the right column (at the board edge). On the real board the header sits at the right edge; the shape draws it in the middle.

Basis:
- Electropeak pinout figure: photo from the component side in this orientation with labels: header rows from the top PWM-R PWM-L, EN-R EN-L, IS-R IS-L, VCC GND (silk "1 2" at the top, "7 8" at the bottom); terminals from the top M-, M+, B+, B-.
- Handson Technology guide, page 3: photo from the component side with the header at the bottom edge and the silk beside it, upper row "VCC R_IS R_EN RPWM" ending at the header mark 7 ... 1, lower row "GND L_IS L_EN LPWM" ending at 8 ... 2; page 4: photo of the solder side with the silk "B- B+ M+ M-" at the terminal pins; page 2: board drawing with the terminals in the order B-, B+, M+, M- from the capacitor. Turned to Electropeak's orientation these give the same header and the same terminal order.

## Sources
1. Infineon Technologies, "BTS 7960 High Current PN Half Bridge NovalithIC, 43 A, 7 mΩ + 9 mΩ", Data Sheet Rev. 1.1, 2004-12-07: https://www.infineon.com/dgdl/Infineon-BTS7960-DS-v01_01-en.pdf?fileId=db3a304412b407950112b43945006d5d — page 2 (PWM capability of up to 25 kHz, "Current limitation level of 43 A typ.", driver circuit with logic level inputs, status flag diagnosis with current sense capability), pin definitions (3 INH inhibit, 6 IS current sense and diagnosis, 7 VS supply), section 4.1 (operating voltage 5.5 to 27.5 V), section 4.4 (high level voltage INH max 2.15 V, IN max 2 V). Text layer read. Accessed 2026-11-29.
2. Handson Technology, "User Guide BTS7960 High Current 43A H-Bridge Motor Driver", SKU DRV-1012, 9 pages: https://www.handsontec.com/dataspecs/module/BTS7960%20Motor%20Driver.pdf — page 1 (input voltage 6 ~ 27 Vdc, peak current 43 A, PWM up to 25 kHz, control input level 3.3~5V), page 3 (photo; table 1 RPWM "Forward Level or PWM signal, Active High", 2 LPWM, 3 R_EN "Forward Drive Enable Input, Active High/ Low Disable", 4 L_EN, 5 R_IS "Forward Drive, Side current alarm output", 6 L_IS, 7 Vcc "+5V Power Supply microcontroller", 8 Gnd), page 4 (B+ "Positive Motor Power Supply. 6 ~ 27VDC", B-, M+, M-; photo of the silk), page 5 (connection table: R_EN and L_EN to 5 V, R_IS and L_IS unconnected). Pages 2 to 4 rendered and read. Accessed 2026-11-29.
3. Electropeak, "Interfacing BTS7960 43A High Power Motor Driver Module with Arduino": https://electropeak.com/learn/interfacing-bts7960-43a-high-power-motor-driver-module-with-arduino/ with the figure https://electropeak.com/learn/wp-content/uploads/2021/01/BTS7960-43A-Driver-Pinout.jpg — figure read as an image; page text via the fetch tool (VCC 5 V, input voltage 6 to 27 V, IS pins current sense, EN pins enable, PWM pins). Accessed 2026-11-29.

## Cross-check
- Header: sources 2 and 3 agree on every position (RPWM, R_EN, R_IS, VCC in the column towards the chips; LPWM, L_EN, L_IS, GND at the edge; 1 and 2 at one end, 7 and 8 at the other).
- Terminals: sources 2 and 3 agree on the order M-, M+, B+, B- with the capacitor beside B-.
- Supply: Handson and Electropeak 6 to 27 V, Infineon 5.5 to 27.5 V for the chip.
- Input level: Handson states 3.3 to 5 V. Its photo shows a 74HC244 between the header and the chips, so Infineon's input thresholds do not apply at the header; the notes give the figure as the vendor's.
- A lab sheet of the Universidad Politécnica de Madrid (IBT2.pdf) answered 403 and was not read.

## Choices
- `board` shape in Electropeak's orientation; the 2 × 4 header as an `inner` block because a board side holds one row only.
- The IS pins are `signal` (analog current sense and fault flag of the chips); Handson calls them "current alarm output", Infineon "Current Sense and Diagnosis".
- The "43 A" is explained in the notes as the chip's typical current-limitation level, which is Infineon's wording.
- Not covered: the continuous current the board and its terminals can carry (no source states it), slew-rate setting, other BTS7960 boards.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| 1 | RPWM | signal | Handson page 3, table and silk beside header mark 1; Electropeak figure, PWM-R top left |
| 4 | L_EN | signal | Handson table "4 L_EN"; Electropeak figure, EN-L |
| 7 | VCC | power | Handson table "7 Vcc" and silk beside mark 7; Electropeak figure, VCC bottom left |
| 8 | GND | ground | Handson table "8 Gnd"; Electropeak figure, GND bottom right |
| B+ | B+ | power | Handson page 4 table and silk; Electropeak figure, third terminal from the top |
| M- | M- | signal | Handson page 4; Electropeak figure, topmost terminal |

UNVERIFIED: no document of the board's maker exists. The logic thresholds at the header and the continuous current rating of the board are not stated by a chip or board maker.
