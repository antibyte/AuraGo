# pam8403_pot_module — PAM8403 stereo amplifier module with volume potentiometer (9 pads in a row) / PAM8403-Stereo-Verstärkermodul mit Lautstärkepoti (9 Pads in einer Reihe)

Kind: cross-checked reproductions for the board layout (two independent vendors' documents; the board has no maker document), chip maker's datasheet (Diodes Incorporated) for the signals and limits
Pins: 9; types: power 1, ground 2, signal 6

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| R- | -OUT_R | Right speaker, negative bridge output; not ground (print rout -) | Rechter Lautsprecher, negativer Brückenausgang; nicht Masse (Aufdruck rout -) | signal |
| R+ | +OUT_R | Right speaker, positive bridge output (print rout +) | Rechter Lautsprecher, positiver Brückenausgang (Aufdruck rout +) | signal |
| L+ | +OUT_L | Left speaker, positive bridge output (print lout +) | Linker Lautsprecher, positiver Brückenausgang (Aufdruck lout +) | signal |
| L- | -OUT_L | Left speaker, negative bridge output; not ground (print lout -) | Linker Lautsprecher, negativer Brückenausgang; nicht Masse (Aufdruck lout -) | signal |
| P- | GND | Supply, negative: ground (print power -) | Versorgung, Minus: Masse (Aufdruck power -) | ground |
| P+ | VCC | Supply, positive: 2.5 to 5.5 V, usually 5 V (print power +) | Versorgung, Plus: 2,5 bis 5,5 V, meist 5 V (Aufdruck power +) | power |
| L | INL | Audio input, left channel | Audioeingang, linker Kanal | signal |
| G | GND | Audio ground of the inputs | Audiomasse der Eingänge | ground |
| R | INR | Audio input, right channel | Audioeingang, rechter Kanal | signal |

The board prints no pad numbers. Its prints are "rout" and "lout" with "-" and "+", "power" with "-" and "+", and "L", "G", "R" at the inputs. The pin numbers are built from these prints (P for power); the names are the chip's signal names and the vendors' VCC and GND.

## View
Written for the board seen from above (component side), the row of nine pads at the left edge, the potentiometer at the lower right with its shaft pointing right: `board`, `connector: none`, only a `left` list. From top to bottom: R-, R+, L+, L-, a gap, P-, P+, a gap, L, G, R.

Basis:
- AZ-Delivery datasheet, pinout figure (photo of the component side in exactly this orientation): "Output R -", "Output R +", "Output L +", "Output L -", "GND", "VCC", "IN L", "GNG" [sic], "IN R" from top to bottom, with the board's own prints "rout", "lout", "power", "L G R" readable beside the pads.
- ProtoSupplies, connections figure (the same board turned half a turn, pads at the right, potentiometer at the upper left): from top to bottom "Audio IN - Right Channel", "Audio Ground", "Audio IN - Left Channel", "Vcc (2.5 - 5.5V)", "Power Ground", "Left Speaker '-'", "Left Speaker '+'", "Right Speaker '+'", "Right Speaker '-'". Read from the bottom this is the same order.

## Sources
1. Diodes Incorporated, "PAM8403 Filterless 3W Class-D Stereo Audio Amplifier", Document number DS36439 Rev. 2 - 3, September 2020: https://www.diodes.com/assets/Datasheets/PAM8403.pdf — features (3 W at 10 % THD, 4 Ω, 5 V; filterless), pin descriptions, supply voltage range 2.5 to 5.5 V. Text layer extracted and read. Accessed 2026-11-29.
2. AZ-Delivery Vertriebs GmbH, "Mini PAM8403 digital stereo amplifier" datasheet (PDF, 4 pages, no date): https://cdn.shopify.com/s/files/1/1509/1638/files/Mini-PAM8403_datasheet.pdf — specifications (operating voltage 2.5 V to 5.5 V; recommended impedance 4 Ω; 3 W × 2; "Potentiometer for volume with on/off position"; "This module does not feature overvoltage protection and short circuit protection"), pinout figure (embedded image extracted and looked at). Accessed 2026-11-29.
3. ProtoSupplies, "PAM8403 Mini Stereo Audio Amp": https://protosupplies.com/product/pam8403-mini-stereo-audio-amp/ — connection list (INPUT L, G, R; Power-, Power+ 2.5 to 5.5 V; ROUT-, ROUT+, LOUT-, LOUT+), 4 or 8 Ω speakers (3 W into 4 Ω, about 1.8 W into 8 Ω at 5 V), "Do not try to tie the two '-' lines (ROUT- and LOUT-) together or to system ground or you will destroy the module"; connections figure https://protosupplies.com/wp-content/uploads/2018/04/PAM8403-Stereo-Amp-Connections-1.jpg (looked at). Accessed 2026-11-29.

## Cross-check
- Layout: both figures agree on all nine pads; the two photos are the same board turned half a turn (unmirrored: component prints read normally in both).
- ProtoSupplies' text lists the speaker header as ROUT-, ROUT+, LOUT-, LOUT+, which is not the physical order; its figure and AZ-Delivery's figure both show R-, R+, L+, L-. The figures were followed, and the notes point out the order.
- Supply 2.5 to 5.5 V in all three sources.

## Choices
- Shape `board` with one `left` list and gaps between the three groups, as both photos show them.
- Numbers "R-" to "L-" as in `pam8403_module`, so that the same pad has the same number on both boards.
- Whether the switch of the potentiometer interrupts the supply was not found in a source; the notes say only that the potentiometer has an off position.
- Not covered: boards with a different order of the groups.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| R- | -OUT_R | signal | AZ-Delivery figure, first pad "Output R -"; ProtoSupplies figure, last pad "Right Speaker '-'" |
| L+ | +OUT_L | signal | AZ-Delivery figure, third pad "Output L +"; ProtoSupplies figure "Left Speaker '+'" |
| P- | GND | ground | AZ-Delivery figure "GND" (power -); ProtoSupplies figure "Power Ground" |
| P+ | VCC | power | AZ-Delivery figure "VCC" (power +); ProtoSupplies figure "Vcc (2.5 - 5.5V)" |
| L | INL | signal | AZ-Delivery figure "IN L"; ProtoSupplies figure "Audio IN - Left Channel" |
| R | INR | signal | AZ-Delivery figure "IN R"; ProtoSupplies figure "Audio IN - Right Channel" |

UNVERIFIED: no document of a board maker exists; what the switch of the potentiometer switches.
