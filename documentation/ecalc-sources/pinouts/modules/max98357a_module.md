# max98357a_module — Adafruit MAX98357A I2S amplifier breakout / Adafruit-MAX98357A-I2S-Verstärkermodul

Kind: authoritative maker documents (Adafruit for the board, Maxim Integrated / Analog Devices for the chip)
Pins: 9; types: power 1, ground 1, signal 4, data 3

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| LRC | LRC | I2S left/right clock (LRCLK, word select), input; low = left channel | I2S-Links/Rechts-Takt (LRCLK, Word Select), Eingang; low = linker Kanal | data |
| BCLK | BCLK | I2S bit clock, input | I2S-Bittakt, Eingang | data |
| DIN | DIN | I2S serial data, input | I2S-Daten, Eingang | data |
| GAIN | GAIN | Gain select: open 9 dB; GND 12 dB; Vin 6 dB; through 100 kΩ to GND 15 dB, to Vin 3 dB | Verstärkungswahl: offen 9 dB; GND 12 dB; Vin 6 dB; über 100 kΩ an GND 15 dB, an Vin 3 dB | signal |
| SD | SD | Shutdown and channel select (SD_MODE): low = shutdown; 1 MΩ pull-up to Vin on the board | Abschaltung und Kanalwahl (SD_MODE): low = abgeschaltet; 1-MΩ-Pull-up nach Vin auf der Platine | signal |
| GND | GND | Ground | Masse | ground |
| Vin | Vin | Supply 2.5 to 5.5 V | Versorgung 2,5 bis 5,5 V | power |
| - | OUTN | Speaker output, negative (terminal marked -); bridge output, not ground | Lautsprecherausgang, Minus (Klemme mit - markiert); Brückenausgang, nicht Masse | signal |
| + | OUTP | Speaker output, positive (terminal marked +); bridge output | Lautsprecherausgang, Plus (Klemme mit + markiert); Brückenausgang | signal |

The board prints names and no numbers; the pin "numbers" are the printed names. The two terminal positions are printed as a circled plus and minus; their names are the chip's output names OUTP and OUTN.

## View
Written for the board seen from above (component side), turned a quarter turn clockwise against Adafruit's photo so that the header is the left edge: `board`, `connector: none`. Left edge from top to bottom: LRC, BCLK, DIN, GAIN, SD, GND, Vin. Right edge: the speaker terminal, "-" above "+".

Basis:
- Adafruit's photo on the pinouts page (component side, header at the bottom): silk "LRC", "BCLK", "DIN", "GAIN", "SD", "GND", "Vin" from left to right at the seven header holes; the two terminal holes at the top edge with the circled "-" at the left and the circled "+" at the right.
- Adafruit's fabrication print (same orientation, same labels, 0.1 inch pitch).
- Turning this picture a quarter turn clockwise puts the bottom edge at the left with its left end (LRC) at the top, and the top edge at the right with its left end ("-") at the top.

The terminal holes (3.5 mm apart) sit above the gaps DIN/GAIN and GAIN/SD in the photo; they are drawn opposite DIN and SD.

## Sources
1. Adafruit Industries, learning guide "Adafruit MAX98357 I2S Class-D Mono Amp", page "Pinouts": https://learn.adafruit.com/adafruit-max98357-i2s-class-d-mono-amp/pinouts — text for every pin (LRC, BCLK, DIN "3.3-5V logic"; no MCLK; GAIN table 15 / 12 / 9 / 6 / 3 dB; SD thresholds 0.16 V, 0.77 V, 1.4 V, internal 100 kΩ pull-down, 1 MΩ to Vin on the board giving the stereo average at 5 V; Vin 2.5 to 5.5 V, 5 V recommended; bridge-tied output, 4 Ω or more, no use as a preamplifier; power table: 4 Ω at 5 V 3 W at 10 % THD and 2.5 W at 1 %); board photo https://cdn-learn.adafruit.com/assets/assets/000/032/613/medium800/adafruit_products_pinouts.jpg (looked at). The page now also covers the stereo board (product 6513), which is not this item. Accessed 2026-11-29.
2. Adafruit Industries, same guide, page "Downloads": https://learn.adafruit.com/adafruit-max98357-i2s-class-d-mono-amp/downloads — mono schematic https://cdn-learn.adafruit.com/assets/assets/000/032/642/medium800/adafruit_products_schem.png ("MAX98357_REV-A", Adafruit Industries, 5/9/2016; looked at and enlarged: JP1 pin 1 VDD, 2 GND, 3 SD_MODE, 4 GAIN, 5 DIN, 6 BCLK, 7 LRCLK; R1 1M from SD_MODE to VDD with the note "LEFT = VDD (0 Ohm), RIGHT = 370K, LEFT/2 + RIGHT/2 = 1.011M"; U1 pins 4 SD_MODE, 16 BCLK, 14 LRCLK, 1 DIN, 9 OUTP, 10 OUTN, 2 GAIN; ferrites FB1, FB2 and 220 pF to the terminal X1, pin 2 VO+, pin 1 VO-); mono fabrication print https://cdn-learn.adafruit.com/assets/assets/000/032/641/medium800/adafruit_products_fabprint.png (looked at). Accessed 2026-11-29.
3. Maxim Integrated (now Analog Devices), "MAX98357A/MAX98357B PCM Input Class D Audio Power Amplifiers", 19-6779 Rev 7, 2/16, copy hosted by Adafruit: https://cdn-shop.adafruit.com/product-files/3006/MAX98357A-MAX98357B.pdf — page 1 (2.5 V to 5.5 V; 3.2 W into 4 Ω at 5 V; no MCLK; 8 kHz to 96 kHz; MAX98357A I2S, MAX98357B left-justified; 16/24/32 bit), absolute maximum ratings (VDD, LRCLK, BCLK and DIN to GND -0.3 V to +6 V; all other pins to VDD + 0.3 V), electrical characteristics (BCLK 32, 48 or 64 times LRCLK; VIH 1.3 V min, VIL 0.6 V max; SD_MODE trip points B0 0.16 V, B1 0.77 V, B2 1.4 V typical; SD_MODE pull-down 100 kΩ), table 3 (LRCLK low = left channel on the MAX98357A), table 5 (SD_MODE control), table 8 (gain selection). Text layer extracted and read. analog.com itself timed out. Accessed 2026-11-29.

## Cross-check
- Header order: the photo and the fabrication print read LRC, BCLK, DIN, GAIN, SD, GND, Vin; the schematic's JP1 runs the other way (pin 1 = VDD ... pin 7 = LRCLK), the same sequence. The board prints no numbers, so JP1's numbers are not used.
- Gain table and SD thresholds: Adafruit's text equals the datasheet (table 8; trip points B0, B1, B2).
- Logic level: Adafruit says 3.3 to 5 V logic; the datasheet gives VIH 1.3 V and an absolute maximum of 6 V for the three I2S inputs. GAIN and SD are limited to VDD + 0.3 V by the datasheet; Adafruit does not mention it.
- Output power: datasheet 3.2 W into 4 Ω at 5 V; Adafruit's table 3 W at 10 % and 2.5 W at 1 % THD. The notes quote the datasheet figure.

## Choices
- Shape `board` turned so that the header is at the left and the speaker terminal at the right (input left, output right); the doc says how it is turned. A `rows` drawing could not show the terminal on the opposite edge.
- I2S lines `data`; GAIN and SD `signal`; the two bridge outputs `signal` (neither is ground).
- Not covered: Adafruit's stereo board (two MAX98357A, product 6513), SparkFun's MAX98357A breakout (another layout) and clone boards; no clone document was read, and the notes say so.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| LRC | LRC | data | Adafruit pinouts page, photo (first hole from the left) and text; schematic JP1 pin 7 LRCLK |
| DIN | DIN | data | Adafruit photo (third hole) and text; schematic JP1 pin 5 |
| SD | SD | signal | Adafruit photo (fifth hole); schematic JP1 pin 3 SD_MODE, R1 1M to VDD; datasheet table 5 |
| Vin | Vin | power | Adafruit photo (seventh hole), "2.5V to 5.5V"; schematic JP1 pin 1 VDD; datasheet supply range |
| + | OUTP | signal | Adafruit photo, right terminal hole marked +; schematic X1 pin 2 VO+ from OUTP |

UNVERIFIED: clone boards (no document read); the exact position of the terminal holes relative to the header pins is approximated.
