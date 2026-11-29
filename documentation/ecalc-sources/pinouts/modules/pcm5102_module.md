# pcm5102_module — PCM5102A I2S DAC module "GY-PCM5102" / PCM5102A-I2S-DAC-Modul „GY-PCM5102“

Kind: cross-checked reproductions for the board (three independent publishers; the board has no maker document), chip maker's datasheet (Texas Instruments) for the signals and limits
Pins: 15; types: power 2, ground 3, signal 6, data 4

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| S1 | SCK | System (master) clock input; tie to ground when unused (solder bridge on the board) | Eingang für den Systemtakt (Master Clock); unbenutzt an Masse legen (Lötbrücke auf der Platine) | data |
| S2 | BCK | I2S bit clock, input | I2S-Bittakt, Eingang | data |
| S3 | DIN | I2S serial data, input | I2S-Daten, Eingang | data |
| S4 | LCK | I2S word clock (LRCK, left/right), input | I2S-Worttakt (LRCK, links/rechts), Eingang | data |
| S5 | GND | Ground | Masse | ground |
| S6 | VIN | Supply input to the two 3.3 V regulators: 5 V (one source: 3.3 to 5 V) | Versorgungseingang zu den zwei 3,3-V-Reglern: 5 V (eine Quelle: 3,3 bis 5 V) | power |
| 1 | FLT | Filter select: low = normal latency, high = low latency (bridge H1L) | Filterwahl: low = normale Latenz, high = geringe Latenz (Brücke H1L) | signal |
| 2 | DEMP | De-emphasis for 44.1 kHz: low = off, high = on (bridge H2L) | De-Emphasis für 44,1 kHz: low = aus, high = ein (Brücke H2L) | signal |
| 3 | XSMT | Soft mute: low = muted, high = not muted (bridge H3L) | Stummschaltung: low = stumm, high = nicht stumm (Brücke H3L) | signal |
| 4 | FMT | Audio format: low = I2S, high = left-justified (bridge H4L) | Audioformat: low = I2S, high = linksbündig (Brücke H4L) | signal |
| 5 | A3V3 | Analog 3.3 V rail of the on-board regulator (no print on the component side) | Analoge 3,3-V-Schiene des Reglers auf der Platine (kein Aufdruck auf der Bauteilseite) | power |
| 6 | AGND | Analog ground (print G) | Analogmasse (Aufdruck G) | ground |
| 7 | ROUT | Line output, right channel (print R) | Line-Ausgang, rechter Kanal (Aufdruck R) | signal |
| 8 | AGND | Analog ground (print G) | Analogmasse (Aufdruck G) | ground |
| 9 | LOUT | Line output, left channel (print L; LROUT on the underside) | Line-Ausgang, linker Kanal (Aufdruck L; LROUT auf der Unterseite) | signal |

## Numbers
The board prints names at the six I2S holes and no numbers there. At the nine-hole side header the component side prints "1", "2", "3", "4", nothing at the fifth hole, then "G", "R", "G", "L"; the underside prints the names FLT, DEMP, XSMT, FMT, A3V3, AGND, ROUT, AGND, LROUT. The printed names could not be used as pin numbers: "G" occurs twice, and numbers longer than two characters would make the pads of the `top` list overlap in the drawing. So the side header is counted 1 to 9 (1 to 4 as printed, 5 as in the schematic of source 2) and the I2S header S1 to S6 from SCK; the doc of the item says so.

## View
Written for the board seen from above (component side: chip, jack), turned so that the 6-pin header is the left edge with SCK at the top: `board`, `connector: right` (the block stands for the 3.5 mm jack, which sits at the end opposite the I2S header; the board has no USB socket). `left`: S1 to S6 from top to bottom. `top`: 1 to 9 from left to right, 1 next to the SCK corner.

Basis:
- makerguides.com, photo "Front and back of PCM5102 Module": component side with the jack at the top; bottom edge from the left SCK, BCK, DIN, LCK, GND, VIN; left edge from the bottom 1, 2, 3, 4, (blank), G, R, G, L. The underside shows the mirror image with the names. Turning the component side a quarter turn clockwise gives the lists used (the bottom edge becomes the left edge with its left end at the top; the left edge becomes the top edge with its lower end at the left).
- pschatzmann's wiki, product photo of the same purple board (perspective): the short edge reads SCK, BCK, DIN, LCK, GND, VIN from the corner next to the long edge that begins with "1", "2".

## Sources
1. Texas Instruments, "PCM510xA 2.1 VRMS, 112/106/100 dB Audio Stereo DAC with PLL and 32-bit, 384 kHz PCM Interface" (PCM5100A, PCM5101A, PCM5102A), SLAS859C, May 2012, revised May 2015: https://www.ti.com/lit/gpn/pcm5102a — features (16-, 24- and 32-bit data; I2S and left-justified; 2.1 V RMS line output; 1.8 V or 3.3 V failsafe LVCMOS inputs; 3-wire I2S with the BCK PLL), pin functions (DEMP "Off (Low) / On (High)", FLT "Normal latency (Low) / Low latency (High)", FMT "I2S (Low) / Left-justified (High)", XSMT "Soft mute (Low) / soft un-mute (High)", SCK system clock input), absolute maximum ratings (supply 3.9 V; digital input voltage 3.9 V with DVDD at 3.3 V), sampling frequency 8 kHz to 384 kHz. Text layer extracted and read. Accessed 2026-11-29.
2. Stefan Maetschke, makerguides.com, "Playing Audio with ESP32 and PCM5102A", 7 February 2026, updated 3 May 2026: https://www.makerguides.com/playing-audio-with-esp32-and-pcm5102/ — text (function pins, bridges H1L to H4L, the SCK bridge on the front, VIN 3.3 to 5 V, the claim that the resistor pack allows 5 V signals; a function pin must not be wired while its bridge is set); photo of both sides https://www.makerguides.com/wp-content/uploads/2026/02/image-12.png, pinout figure https://www.makerguides.com/wp-content/uploads/2026/02/image-17.png, module schematic https://www.makerguides.com/wp-content/uploads/2026/02/image-14.png (two ME6211C33M5G regulators "A 3.3V" and "D 3.3V" from VIN; 22 Ω in series with SCK, BCK, DIN, LRCK; jumper from SCK to ground; 470 Ω from OUTL and OUTR to the jack; header "1 FLT, 2 DEMP, 3 XSMT, 4 FMT, 5 A3V3, G AGND, R ROUT, G AGND, L LOUT"; bridges H1L FLT, H2L DEMP, H3L XSMT, H4L FMT with the usual positions low, low, high, low). All three images looked at. Accessed 2026-11-29.
3. Phil Schatzmann, arduino-audio-tools wiki, "External DAC": https://github.com/pschatzmann/arduino-audio-tools/wiki/External-DAC — section on the HiLetgo PCM5102 board: table SCK, BCK, DIN, LCK, GND, VIN (VIN to 5 V), bridges H1L FLT, H2L DEMP, H3L XSMT, H4L FMT with the meanings of low and high, suggested state FLT low, DEMP low, XSMT high, FMT low; product photo (seller's picture, looked at). Accessed 2026-11-29.
4. Dale Whinham, mt32-pi wiki, "GY-PCM5102 DAC module" (read through the mirror github-wiki-see.page): https://github.com/dwhinham/mt32-pi/wiki/GY-PCM5102-DAC-module — pin table SCK (grounded), BCK, DIN, LCK, GND, VIN (to the 5 V pin of the Raspberry Pi); "four solder-pad jumpers on the back" that must be set 1 = L, 2 = L, 3 = H, 4 = L; some boards arrive with none soldered or set wrongly. Text read. Accessed 2026-11-29.

## Cross-check
- 6-pin header: sources 2, 3 and 4 give the same six names in the same order.
- Side header: the names rest on the underside photo and the schematic of source 2; the photo of source 3 shows the same digits on the component side. No second publisher shows the underside.
- Bridges: sources 2 and 3 agree on H1L to H4L and their functions; sources 2, 3 and 4 agree on the usual state low, low, high, low. The meanings of low and high are TI's. Source 2's table calls FMT low "right justified"; its own schematic and TI say I2S, which is used.
- Logic level: TI limits the digital inputs to 3.9 V; source 2 says the 22 Ω resistors allow 5 V signals. The notes state both and follow TI.
- VIN: sources 3 and 4 use 5 V, source 2 says 3.3 to 5 V.
- The underside prints "LROUT" at the ninth hole; schematic and component side say LOUT and "L".

## Choices
- Shape `board` with the I2S header as `left` and the side header as `top`; `connector: right` marks the 3.5 mm jack.
- SCK is `data` (a clock of the audio bus); the four function pins and the two line outputs `signal`; A3V3 `power` (a rail of the board, an output).
- Not covered: Adafruit's PCM5102 board, pHAT boards for the Raspberry Pi and other PCM5102 boards with another layout; whether a given clone has its bridges closed.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| S1 | SCK | data | makerguides photo (first I2S hole) and schematic; pschatzmann table; TI pin functions |
| S2 | BCK | data | makerguides photo (second hole); mt32-pi table; TI pin functions |
| S4 | LCK | data | makerguides photo (fourth hole), schematic LRCK; mt32-pi table |
| S6 | VIN | power | makerguides photo (sixth hole), schematic: VIN to the regulators; pschatzmann table |
| 3 | XSMT | signal | makerguides underside photo and schematic "3 XSMT", bridge H3L; TI pin functions |
| 4 | FMT | signal | makerguides underside photo and schematic "4 FMT", bridge H4L; TI pin functions |
| 5 | A3V3 | power | makerguides underside photo and schematic "5 A3V3" |
| 9 | LOUT | signal | makerguides photos ("L", "LROUT") and schematic "L LOUT" |

UNVERIFIED: no document of a board maker exists; the names of the side header rest on one publisher's photo and schematic; the schematic's authorship is not stated; the lower limit of VIN.
