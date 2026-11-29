# pam8403_module — PAM8403 stereo amplifier module without volume control (9 pads) / PAM8403-Stereo-Verstärkermodul ohne Lautstärkeregler (9 Pads)

Kind: cross-checked reproductions for the board layout (two independent publishers; the board has no maker document), chip maker's datasheet (Diodes Incorporated) for the signals and limits
Pins: 9; types: power 1, ground 2, signal 6

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| L | INL | Audio input, left channel (print L) | Audioeingang, linker Kanal (Aufdruck L) | signal |
| G | GND | Audio ground of the inputs (print: ground symbol) | Audiomasse der Eingänge (Aufdruck: Massesymbol) | ground |
| R | INR | Audio input, right channel (print R) | Audioeingang, rechter Kanal (Aufdruck R) | signal |
| 5V+ | 5V | Supply, positive: 2.5 to 5.5 V, usually 5 V (print 5V, +) | Versorgung, Plus: 2,5 bis 5,5 V, meist 5 V (Aufdruck 5V, +) | power |
| 5V- | GND | Supply, negative: ground (print 5V, -) | Versorgung, Minus: Masse (Aufdruck 5V, -) | ground |
| L- | -OUT_L | Left speaker, negative bridge output; not ground | Linker Lautsprecher, negativer Brückenausgang; nicht Masse | signal |
| L+ | +OUT_L | Left speaker, positive bridge output | Linker Lautsprecher, positiver Brückenausgang | signal |
| R+ | +OUT_R | Right speaker, positive bridge output | Rechter Lautsprecher, positiver Brückenausgang | signal |
| R- | -OUT_R | Right speaker, negative bridge output; not ground | Rechter Lautsprecher, negativer Brückenausgang; nicht Masse | signal |

The board prints no pad numbers. Its prints are "L", a ground symbol and "R" at the three input pads, "5V" with "+" and "-" at the supply pads and "L OUT R" with "- +" and "+ -" at the two output pairs. The pin numbers are built from these prints (G for the ground symbol); the names are the chip's signal names.

## View
Written for the board seen from above (component side), turned so that the edge with the inputs and the supply is at the left with the input L in the upper corner: `board`, `connector: none`. Left edge from top to bottom: L, G, R, a gap, 5V+, 5V-. Right edge from top to bottom: L-, L+, a gap, R+, R-. The four corner pads are L, 5V-, L- and R-.

Basis:
- components101, pinout figure (photo of the component side with the outputs at the upper edge): upper edge from the left the pair "- +" (Left Channel Output) and the pair "+ -" (Right Channel Output) with the print "L OUT R" between them; lower edge from the left "L", ground symbol, "R" (inputs), then "5V" with "+" and "-". A quarter turn clockwise gives the lists used.
- Envistia Mall, hookup figure (the same board, outputs at the left edge): left edge from the top -, +, +, - (two speakers, the minus wires on the corner pads); right edge from the top 5V -, 5V +, R, GND, L. Half a turn gives the lists used.

## Sources
1. Diodes Incorporated, "PAM8403 Filterless 3W Class-D Stereo Audio Amplifier", Document number DS36439 Rev. 2 - 3, September 2020 (marked "not recommended for new design, use PAM8406"): https://www.diodes.com/assets/Datasheets/PAM8403.pdf — features (3 W output at 10 % THD with a 4 Ω load and 5 V supply; filterless; short circuit protection; thermal shutdown), pin descriptions (+OUT_L, -OUT_L, INL, INR, -OUT_R, +OUT_R, MUTE, SHDN, VREF), recommended operating conditions (supply voltage range 2.5 to 5.5 V), closed loop gain 24 dB. Text layer extracted and read. Accessed 2026-11-29.
2. components101, "PAM8403 Stereo Audio Amplifier Module", 26 May 2020: https://components101.com/modules/pam8403-stereo-audio-amplifier-module — pin table (+OUT_L, -OUT_L, INL, INR, -OUT_R, +OUT_R, 5V, GND), working voltage 2.5 to 5.5 V, 3 W + 3 W at 4 Ω; pinout figure https://components101.com/sites/default/files/component_pin/PAM8403-Module-Pinout.jpg (looked at). Accessed 2026-11-29.
3. Envistia Mall, "PAM8403 2-Channel Stereo Class D Audio Power Amplifier User Guide", 23 March 2026: https://envistiamall.com/blogs/learn/pam8403-2-channel-stereo-class-d-audio-power-amplifier-user-guide — pad table (VCC / 5V / +, GND / -, L, R, GND, L+, L-, R+, R-), supply 2.5 to 5.5 V, speakers 4 to 8 Ω, "Do NOT connect either speaker terminal to ground or to each other"; hookup figure https://cdn.shopify.com/s/files/1/1641/0911/files/PAM8403-hookup-diagram_600x600.png (looked at). Accessed 2026-11-29.
4. ProtoSupplies, "PAM8403 Mini Stereo Audio Amp" (the board with potentiometer, see `pam8403_pot_module`): https://protosupplies.com/product/pam8403-mini-stereo-audio-amp/ — only for the warning "Do not try to tie the two '-' lines (ROUT- and LOUT-) together or to system ground or you will destroy the module" and 3 W into 4 Ω, about 1.8 W into 8 Ω at 5 V. Text read. Accessed 2026-11-29.
5. Conrad Electronic (TRU Components), operating instructions "Mini Digital Amplifier Board for Arduino", item 2268141, version 09/20 (a third layout, with pin header and SW pins): https://asset.conrad.com/media10/add/160267/c1/-/en/002268141ML00/manual-2268141-tru-components-tc-9072564-1-ks-vhodne-pre-arduino.pdf — only for "The earth of the left and right loudspeaker connections cannot be bridged!" and to establish that other layouts exist. Text read. Accessed 2026-11-29.
6. AZ-Delivery, "Mini PAM8403" datasheet (the board with potentiometer): https://cdn.shopify.com/s/files/1/1509/1638/files/Mini-PAM8403_datasheet.pdf — only for "This module does not feature overvoltage protection and short circuit protection". Accessed 2026-11-29.

## Cross-check
- Layout: sources 2 and 3 show the same board in two orientations; all nine pads agree, including the polarity of both output pairs (minus on the corner pads) and of the supply pads (minus on the corner pad).
- Which output pair belongs to which channel rests on the silk "L OUT R" in the photo of source 2 and its captions; source 3 does not label the channels in its figure.
- Supply 2.5 to 5.5 V in all sources.
- Protection: the chip maker lists short circuit protection and thermal shutdown; source 6 says its module has none. Both statements are in the notes.

## Choices
- Shape `board` turned so that inputs and supply are at the left and the outputs at the right; gaps separate the groups as on the board.
- The four outputs are `signal` (bridge outputs, none is ground); the two audio inputs `signal`.
- The board with potentiometer is a separate item (`pam8403_pot_module`), because its pads lie in one row in another order.
- Not covered: the board with pin header and standby/mute pins (source 5), PAM8403 boards with Bluetooth or USB.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| L | INL | signal | components101 figure "L", Left Channel Input; Envistia figure "L" on the corner pad |
| G | GND | ground | components101 figure, ground symbol, "GND"; Envistia figure "GND" |
| 5V+ | 5V | power | components101 figure "5V", "+"; Envistia figure, red wire; Diodes 2.5 to 5.5 V |
| 5V- | GND | ground | components101 figure "-", "GND"; Envistia figure, black wire on the corner pad |
| L- | -OUT_L | signal | components101 figure, L OUT pair, "-" on the corner pad; Envistia figure, black speaker wire |
| R+ | +OUT_R | signal | components101 figure, R OUT pair, "+" on the inner pad; Envistia figure, red speaker wire |

UNVERIFIED: no document of a board maker exists; the left/right assignment of the two output pairs rests on one photo; whether a given clone's chip has the protection functions of the Diodes part.
