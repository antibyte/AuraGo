# viper22a — VIPer22A-E off-line primary switcher (DIP-8) / VIPer22A-E Primär-Schaltregler (DIP-8)

Kind: authoritative maker document
Pins: 8; types: ground 2, power 5, signal 1

## View
Shape `dip`, 8 pins: top view, notch at the top, pin 1 top left, pins counter-clockwise: 1 SOURCE, 2 SOURCE, 3 FB, 4 VDD on the left and 8 DRAIN, 7 DRAIN, 6 DRAIN, 5 DRAIN on the right. Basis: Figure 2 "Pin connection" of the maker's datasheet, DIP-8 and SO-8, with the same numbering. I rendered PDF page 6 to an image and looked at it.

## Sources
1. STMicroelectronics, VIPer22A-E, VIPer22ADIP-E, VIPer22AS-E Low power OFF-line SMPS primary switcher, Doc ID 12050 Rev 2 (November 2010), https://www.st.com/resource/en/datasheet/viper22a-e.pdf, page 1, pages 3 to 6 (Tables 2 to 7, Figure 2), accessed 2026-12.

## Cross-check
One maker document; the figure and the pin-function table agree. The older VIPer22A (without -E) datasheet was not read.

## Choices
- Pin types: SOURCE `ground` (primary ground), DRAIN `power` (a high-voltage node), VDD `power`, FB `signal`. Two names appear on several pins (SOURCE twice, DRAIN four times), as in the maker's figure.
- `vds` is the switching drain-source limit of the absolute maximum table; BVDSS min 730 V is the same value. `vsupply` is the VDD range of the feature list; the VDD overvoltage threshold is 42 V typical.
- `pout` is the typical power capability, not a guaranteed limit.
- `rds_on` values are in ohm (this is a 15 Ω MOSFET).

## Specs
| param | value | condition | page / table |
| --- | --- | --- | --- |
| type | Off-line SMPS primary switcher, 60 kHz | - | ST VIPer22A-E datasheet Doc ID 12050 Rev 2 (November 2010), page 1 |
| vds | max 730 V | switching drain-source voltage, TJ = 25 °C to 125 °C, start-up current source off | ST VIPer22A-E datasheet Doc ID 12050 Rev 2 (November 2010), Table 2 (absolute maximum rating), page 3 |
| tstg | min -55 °C, max 150 °C | - | ST VIPer22A-E datasheet Doc ID 12050 Rev 2 (November 2010), Table 2, page 3 |
| vsupply | min 9 V, max 38 V | VDD range | ST VIPer22A-E datasheet Doc ID 12050 Rev 2 (November 2010), page 1 (features) |
| icc | typ 3 mA, max 5 mA | operating supply current, not switching, IFB = 2 mA, VDD = 18 V | ST VIPer22A-E datasheet Doc ID 12050 Rev 2 (November 2010), Table 5 (IDD0), page 4 |
| ilim | min 0.56 A, typ 0.7 A, max 0.84 A | peak current limitation, VFB = 0 V | ST VIPer22A-E datasheet Doc ID 12050 Rev 2 (November 2010), Table 7 (IDlim), page 5 |
| rds_on | typ 15 Ω, max 17 Ω | ID = 0.4 A, TJ = 25 °C | ST VIPer22A-E datasheet Doc ID 12050 Rev 2 (November 2010), Table 4 (rDS(on)), page 4 |
| rds_on | max 31 Ω | ID = 0.4 A, TJ = 100 °C | ST VIPer22A-E datasheet Doc ID 12050 Rev 2 (November 2010), Table 4 (rDS(on)), page 4 |
| pout | typ 20 W | DIP-8, European mains 195 V to 265 V AC | ST VIPer22A-E datasheet Doc ID 12050 Rev 2 (November 2010), Table 1 (typical power capability), page 1 |
| pout | typ 12 W | DIP-8, US / wide range 85 V to 265 V AC | ST VIPer22A-E datasheet Doc ID 12050 Rev 2 (November 2010), Table 1, page 1 |
| fsw | min 54 kHz, typ 60 kHz, max 66 kHz | oscillator frequency total variation, VDD = VDDoff to 35 V, TJ = 0 °C to 100 °C | ST VIPer22A-E datasheet Doc ID 12050 Rev 2 (November 2010), Table 6, page 5 |
| rth_ja | max 45 °C/W | DIP-8, on 200 mm² of copper connected to all DRAIN pins | ST VIPer22A-E datasheet Doc ID 12050 Rev 2 (November 2010), Table 3 (thermal data), page 3 (SO-8: 55 °C/W) |
| rth_jc | max 15 °C/W | DIP-8 | ST VIPer22A-E datasheet Doc ID 12050 Rev 2 (November 2010), Table 3, page 3 (SO-8: 25 °C/W) |
