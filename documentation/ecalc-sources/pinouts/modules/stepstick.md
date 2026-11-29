# stepstick — Stepper driver module, StepStick format (2×8) / Schrittmotortreiber-Modul, StepStick-Format (2×8)

Kind: authoritative maker documents (Pololu for its A4988 and DRV8825 carriers, Watterott for its TMC2208 SilentStepStick), each for its own board
Pins: 16 per variant; types: a4988 power 2, ground 2, signal 12; drv8825 power 1, ground 2, signal 13; tmc2208 power 2, ground 2, signal 9, data 2, nc 1

## Pins
| No. | A4988 (Pololu) | DRV8825 (Pololu) | TMC2208 SilentStepStick (Watterott) |
| --- | --- | --- | --- |
| L1 | ENABLE (signal) | ENABLE (signal) | EN (signal) |
| L2 | MS1 (signal) | M0 (signal) | MS1 (signal) |
| L3 | MS2 (signal) | M1 (signal) | MS2 (signal) |
| L4 | MS3 (signal) | M2 (signal) | PDN_UART (data) |
| L5 | RESET (signal) | RESET (signal) | PDN_UART (data) |
| L6 | SLEEP (signal) | SLEEP (signal) | NC (nc) |
| L7 | STEP (signal) | STEP (signal) | STEP (signal) |
| L8 | DIR (signal) | DIR (signal) | DIR (signal) |
| R1 | VMOT (power) | VMOT (power) | VM (power) |
| R2 | GND (ground) | GND (ground) | GND (ground) |
| R3 | 2B (signal) | B2 (signal) | M2B (signal) |
| R4 | 2A (signal) | B1 (signal) | M2A (signal) |
| R5 | 1A (signal) | A1 (signal) | M1A (signal) |
| R6 | 1B (signal) | A2 (signal) | M1B (signal) |
| R7 | VDD (power) | FAULT (signal) | VIO (power) |
| R8 | GND (ground) | GND (ground) | GND (ground) |

The function texts (English and German) are in the catalog entry; they repeat the makers' statements listed under Sources.

## View
Written as the makers draw their boards, with the motor supply pin at the top right: `board` shape, `left` = L1 to L8, `right` = R1 to R8, both from the top. Pololu's diagrams show the component side (chip and trimmer visible); Watterott's figure is the "View from the top side." This is the view from above only while that side faces up. Pololu's DRV8825 page describes both ways of fitting the headers ("Installing the header pins so that the silkscreen side is up and the components are down can limit the range of motion of the trimpot"), so a Pololu carrier can sit with the drawn side facing down, and the layout seen from above is then the mirror image; the doc of the item says so. An earlier wording ("seen from above, the side opposite the pins") equated the drawn side with the upper side and was corrected by the review of 2026-11-29. The boards print no pin numbers; L and R with a running number are this catalog's.

Basis:
- Pololu, minimal wiring diagrams of both carriers: a photo of the component side with the labels beside the pads. A4988: left ENABLE, MS1, MS2, MS3, RESET, SLEEP, STEP, DIR; right VMOT, GND, 2B, 2A, 1A, 1B, VDD, GND. DRV8824/DRV8825: left ENABLE, M0, M1, M2, RESET, SLEEP, STEP, DIR; right VMOT, GND, B2, B1, A1, A2, FAULT, GND.
- Watterott, pin configuration TMC2208: the page says "View from the top side."; drawing with left EN, MS1, MS2, PDN_UART, PDN_UART ("depending on jumper position"), an unlabelled sixth pad, STEP, DIR; right VM, GND, M2B, M2A, M1A, M1B, VIO, GND; three extra pads at the top beside EN (VREF, DIAG, INDEX on v1.x; DIAG, VREF, INDEX on v2.x).

## Sources
1. Pololu, "A4988 Stepper Motor Driver Carrier" (item 1182): https://www.pololu.com/product/1182 and the figure "Minimal wiring diagram for connecting a microcontroller to an A4988 stepper motor driver carrier (full-step mode)", https://a.pololu-files.com/picture/0J10073.600.jpg — figure read as an image; page text via the fetch tool: logic supply 3 to 5.5 V across VDD and GND, motor supply 8 to 35 V across VMOT and GND, at least 47 µF across VMOT and GND, RST floating and normally tied to the adjacent SLP, STEP and DIR not pulled to any voltage, MS1 and MS3 100 kΩ and MS2 50 kΩ pull-downs, microstep table (all high = sixteenth step), IC rated 2 A per coil, about 1 A per coil without heat sink, warning about connecting or disconnecting the motor while powered. Accessed 2026-11-29.
2. Pololu, "DRV8825 Stepper Motor Driver Carrier, High Current" (item 2133): https://www.pololu.com/product/2133 and the figure "Minimal wiring diagram for connecting a microcontroller to a DRV8824/DRV8825 stepper motor driver carrier (full-step mode)", https://a.pololu-files.com/picture/0J4232.600.png — figure read as an image (motor power supply 8.2 to 45 V, logic power supply 2.5 to 5.25 V at the controller); page text via the fetch tool: "The DRV8825 driver IC has a maximum current rating of 2.5 A per coil, but the current sense resistors further limit the maximum current to 2.2 A", about 1.5 A per phase without heat sink, RESET and SLEEP "must be high to enable the driver" with a logic high between 2.2 and 5.25 V, "The pin used to supply logic voltage to the A4988 is used as the DRV8825's FAULT output", "it is safe to connect the FAULT pin directly to a logic supply" (1.5 kΩ series resistor, 10 kΩ pull-up to SLEEP), "Built-in regulator (no external logic voltage supply needed)", ENBL enabled by default, 100 kΩ pull-downs on STEP, DIR and the MODE pins, the A4988's 1/16 setting selects 1/32. Accessed 2026-11-29.
3. Watterott electronic, SilentStepStick documentation, "Pin Configuration TMC2208": https://learn.watterott.com/silentstepstick/pinconfig/tmc2208/ with the figures tmc2208_v1.png and tmc2208_v2.png in the same folder — figures read as images; table via the fetch tool: VM "Motor Supply Voltage (5.5-35V)", VIO "Logic Supply Voltage (3.3-5V)", EN "Enable Motor Outputs (GND=on, VIO=off)", MS1 and MS2 "Step-Configuration, pd", PDN_UART "UART and Auto Power Down Control", DIAG, INDEX, VREF, M1A/M1B "Motor Coil 1", M2A/M2B "Motor Coil 2", STEP, DIR. Accessed 2026-11-29.
4. Watterott electronic, SilentStepStick documentation, "Comparison": https://learn.watterott.com/silentstepstick/comparison/ — TMC2208: VM 5.5 - 35V, VIO 3 - 5V, phase current max (RMS) 1.2A with the footnote that the maximum is only possible with a heat sink and active cooling. Read via the fetch tool. Accessed 2026-11-29.
5. Watterott electronic, SilentStepStick hardware files (the pin configuration page links them: "Further infos can be also found in the schematics PDF file"), https://github.com/watterott/SilentStepStick/tree/master/hardware — Eagle schematics `SilentStepStick-TMC2208_v12.sch` and `SilentStepStick-TMC2208_v20.sch`, nets read from the XML. v1.2: header JP1 pin 8 EN (chip ENN, R2 20k to VIO), 7 MS1, 6 MS2, 5 and 4 to the two outer pads of the 3-way solder jumper J2 (middle pad PDN_UART, R1 20k to GND), 3 to the 2-way solder jumper J1 whose other pad is the net CLK (chip CLK, R3 20k to GND), 2 STEP, 1 DIR; JP2 pin 1 VM, 2 GND, 3 OA2, 4 OA1, 5 OB1, 6 OB2, 7 VIO, 8 GND; DIAG, INDEX and VREF on single pads. v2.0: the same, but pin 3 of the left header is on no net and R3 is gone; R2 20k between VIO and EN as before. Whether J1 is closed on delivered v1.x boards is not stated in the schematic. Added by the review of 2026-11-29. Accessed 2026-11-29.
6. Chip makers' datasheets, read from the text layer for the limits only (review of 2026-11-29): Allegro A4988 (copy linked by Pololu, https://www.pololu.com/file/0J450/A4988.pdf: absolute maximum load supply 35 V, logic supply -0.3 to 5.5 V) and Texas Instruments DRV8825 (https://www.ti.com/lit/ds/symlink/drv8825.pdf: "8.2-V to 45-V Operating Supply Voltage Range", "2.5-A Maximum Drive Current at 24 V", input high voltage up to 5.25 V, internal pulldown resistance 100 kΩ, nFAULT open-drain). Accessed 2026-11-29.

## Cross-check
- Each board is documented by its own maker; the three makers' drawings share the view (from above) and the positions of the motor supply, the two grounds, the coil pins, STEP and DIR.
- Differences between the variants, which are the point of the item: L2 to L6 (microstep, reset, sleep against PDN_UART and an unused pad) and R7 (VDD, FAULT, VIO).
- TMC2208 logic supply: the pin table says 3.3 to 5 V, the comparison table 3 to 5 V; the catalog uses the pin table.
- The current ratings in the notes are quoted from Pololu and Watterott and say so; the DRV8825 note now includes Pololu's 2.2 A limit of the carrier (sense resistors). The supply and logic limits of the A4988 and the DRV8825 agree with the chip makers' datasheets (source 6). Trinamic's TMC2208 datasheet was not read.
- TMC2208 EN: Watterott's table says "GND=on, VIO=off"; both schematics (source 5) have 20 kΩ from EN to VIO, so the driver is off while EN is open. Pololu's DRV8825 carrier is the opposite (enabled when ENABLE is open, source 2).
- TMC2208 sixth pad of the left row: unlabelled in the figure; per source 5 it goes through a solder jumper to CLK on v1.2 and to nothing on v2.0. The coil pairs of the figure agree with the schematics (M2B/M2A = OA2/OA1, M1A/M1B = OB1/OB2).

## Choices
- `board` with two columns of eight, numbers L1 to L8 and R1 to R8 from the top, so that the three variants share one set of pin numbers.
- The id `stepstick` and the name use the common name of the format; Pololu calls its boards carriers, Watterott SilentStepStick.
- TMC2208: PDN_UART is `data` (a UART line), L6 stays `nc` with the name NC because Watterott's figure gives it no label and the v2.0 schematic leaves it unconnected; its function text names the CLK path of the v1.2 schematic; the three extra pads beside L1 are outside the 2 × 8 set and are described in the notes only.
- DRV8825 R7 FAULT is `signal`, not `power`, with a pin note on the A4988 compatibility.
- The 180-degree remark in the notes is derived from the layout (the DIR pin lands on the VMOT socket position), not stated by a maker.
- Not covered: boards of other makers in this format (clones of the A4988 and DRV8825 carriers, FYSETC or BigTreeTech TMC boards), the DRV8824, DRV8834 and other Pololu carriers, current-limit setting.

## Spot-check
| Variant | No. | Name | Type | Reference |
| --- | --- | --- | --- | --- |
| a4988 | L1 | ENABLE | signal | Pololu 1182 wiring diagram, left column, first pin |
| a4988 | R1 | VMOT | power | same, right column, first pin; motor power supply 8-35 V |
| a4988 | R7 | VDD | power | same, right column, seventh pin; logic power supply 3-5.5 V |
| drv8825 | L2 | M0 | signal | Pololu 2133 wiring diagram, left column, second pin |
| drv8825 | R7 | FAULT | signal | same, right column, seventh pin; page text on the FAULT output |
| drv8825 | R1 | VMOT | power | same; motor power supply 8.2-45 V |
| tmc2208 | L4 | PDN_UART | data | Watterott figure, left column, fourth pin |
| tmc2208 | L6 | NC | nc | Watterott figure, sixth pad without a label |
| tmc2208 | R7 | VIO | power | Watterott figure and table, 3.3-5 V |

UNVERIFIED: boards of other makers in this format; Trinamic's datasheet was not read, and the other two chip datasheets only for their limits. Whether the solder jumper between the sixth left pad and CLK is closed on delivered v1.x SilentStepSticks, and the SilentStepStick versions other than v1.2 and v2.0 (v1.0, v1.1, v1.3), were not checked. Which side of a given board faces up depends on how its headers were soldered.
