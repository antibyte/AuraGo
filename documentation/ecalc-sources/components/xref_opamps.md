# xref_opamps — Replacement types: operational amplifiers / Ersatztypen: Operationsverstärker

Kind: derived from catalog data (no new measurements): every number restates a key datum of the pinout page named in the Rows table; the comparison itself is by the authors
Guide-value note needed: yes (ratings of different parts are stated under different conditions; always check the data sheet of the actual part)

## Columns
| id | meaning (en) | Bedeutung (de) | unit | numeric? |
|---|---|---|---|---|
| part | Part | Bauteil | – | no (text) |
| type | Channels | Kanäle | – | no (text) |
| package | Case | Gehäuse | – | no (text) |
| pins | Pins 1 to N | Pins 1 bis N | – | no (text) |
| vmin | Min. supply voltage | Min. Versorgungsspannung | V | yes (dim voltage) |
| vmax | Max. supply voltage | Max. Versorgungsspannung | V | yes (dim voltage) |
| gbw | Gain-bandwidth product (typ., else min.) | Verstärkungs-Bandbreite-Produkt (typ., sonst min.) | Hz | yes (dim frequency) |
| slew | Slew rate (typ., else min.) | Anstiegsgeschwindigkeit (typ., sonst min.) | – | yes (dim slew_rate) |
| substitutes | Substitutes (own comparison) | Ersatztypen (eigener Vergleich) | – | no (text) |
| remark | Remark | Hinweis | – | no (text) |

## How the cells are derived
Each row is one part (a pinout item, or one variant of an item). `vmax`, `imax` and `ptot` are the first spec of the parameters vceo | vds | vrrm | vin_max | vdrm (voltage), ic | id | if_av | if_dc | it_rms | iout (current) and ptot (power) of the part's effective specs (variant specs merged over the item specs), value = max, else typ, else min; where the page lists a parameter under several conditions the first listed one counts (for example Ptot of the SOT-23 transistors on FR-5, not on alumina). `pins` are the pin names in the order of the drawing list of the page (`shape.pins`), the pin `case` of the TO-3 written as `case`; `package` is the case named in the item name.
`vmax` is the first vsupply spec (max) and `vmin` its minimum; the first condition decides whether the value is per rail (LM741, NE5532) or the total between the rails. `gbw` and `slew` are the first gbw and slew spec (typ, else min, else max); the slew rate is stored in V/us. `type` is the number of amplifiers: the first word of the type text (Single, Dual, Quad), and Single where the text names none (LM741, OP07). `pins` are the function names at pins 1 to N, shortened to OUTn, INn-, INn+, V-, V+, OUT, IN-, IN+, N1 and N2 (offset null), NC; the original names are on the pinout pages. Comparators (LM393, LM339, LM311) are not in the table: they have no compensation and no bandwidth or slew rate, and the LM393 has the pins of the LM358 but must not replace it. The extra pin-compatible rules are a minimum supply that is not higher and a gain-bandwidth product and slew rate that are not lower.

## Substitutes
Generated from the columns, then ordered by closeness of the ratings; the other-package pairs and the first entries of pins differ are curated. Vocabulary (fixed, en / de): pin-compatible / pinkompatibel = same case, same pin order, same polarity or class, every rating (vmax, imax, ptot) at least as high where both are known; pins differ / andere Pinfolge = same case and class but another pin order, both orders named; other package / anderes Gehäuse = other case (curated pairs, vmax and imax at least as high), case and pin order named; lower rating / geringerer Grenzwert = same case and pin order with at least one rating lower, none below 40 %, the lower value named. At most two pin-compatible parts, two pin-differ parts, one other-package part and one lower-rating part per row. Only parts that are rows of the same table are named. For op-amps there are no lower-rating entries (supply values are per rail for some parts, total for others). For transistors a part with more than three times the voltage rating is not listed as pin-compatible.

## Rows
| part | pinout item | variant | pins | substitutes (en) |
|---|---|---|---|---|
| LM741 | lm741 | – | N1 IN- IN+ V- N2 OUT V+ NC | TL071 – pin-compatible; NE5534 – pins differ (BALANCE IN- IN+ V- COMP OUT V+ COMP/BAL instead of N1 IN- IN+ V- N2 OUT V+ NC) |
| TL071 | tl071 | – | N1 IN- IN+ V- N2 OUT V+ NC | OP07 – pins differ (N1 IN- IN+ V- NC OUT V+ N2 instead of N1 IN- IN+ V- N2 OUT V+ NC) |
| OP07 | op07 | – | N1 IN- IN+ V- NC OUT V+ N2 | TL071 – pins differ (N1 IN- IN+ V- N2 OUT V+ NC instead of N1 IN- IN+ V- NC OUT V+ N2) |
| NE5534 | ne5534 | – | BALANCE IN- IN+ V- COMP OUT V+ COMP/BAL | OP07 – pins differ (N1 IN- IN+ V- NC OUT V+ N2 instead of BALANCE IN- IN+ V- COMP OUT V+ COMP/BAL) |
| LM358 | lm358 | – | OUT1 IN1- IN1+ V- IN2+ IN2- OUT2 V+ | – |
| TL072 | tl072 | – | OUT1 IN1- IN1+ V- IN2+ IN2- OUT2 V+ | TL082 – pin-compatible |
| TL082 | tl082 | – | OUT1 IN1- IN1+ V- IN2+ IN2- OUT2 V+ | TL072 – pin-compatible |
| NE5532 | ne5532 | – | OUT1 IN1- IN1+ V- IN2+ IN2- OUT2 V+ | – |
| LM833 | lm833 | – | OUT1 IN1- IN1+ V- IN2+ IN2- OUT2 V+ | – |
| MCP6002 | mcp6002 | – | OUT1 IN1- IN1+ V- IN2+ IN2- OUT2 V+ | – |
| LM324 | lm324 | – | OUT1 IN1- IN1+ V+ IN2+ IN2- OUT2 OUT3 IN3- IN3+ V- IN4+ IN4- OUT4 | – |
| TL074 | tl074 | – | OUT1 IN1- IN1+ V+ IN2+ IN2- OUT2 OUT3 IN3- IN3+ V- IN4+ IN4- OUT4 | TL084 – pin-compatible |
| TL084 | tl084 | – | OUT1 IN1- IN1+ V+ IN2+ IN2- OUT2 OUT3 IN3- IN3+ V- IN4+ IN4- OUT4 | TL074 – pin-compatible |

## Sources
1. Pinout item `lm741` (LM741 (DIP-8)), record `documentation/ecalc-sources/pinouts/discretes/lm741.md`, maker documents: Texas Instruments LM741 datasheet SNOSC25D (October 2015), section 5, NAB package figure and Pin Functions table; cross-checked against STMicroelectronics UA741 datasheet Doc ID 5304 Rev 2 (May 2009), page 1, pin connections
2. Pinout item `tl071` (TL071 (DIP-8)), record `documentation/ecalc-sources/pinouts/discretes/tl071.md`, maker documents: Texas Instruments TL07xx datasheet SLOS080W (July 2025), section 4, Figure 4-3 and Table 4-1 (TL071x D and P), Figure 4-4 and Table 4-2 (TL071C PS, offset pins); sections 5.1, 5.3, 5.8, 5.9
3. Pinout item `op07` (OP07 (DIP-8)), record `documentation/ecalc-sources/pinouts/discretes/op07.md`, maker documents: Texas Instruments OP07, OP07C, OP07D datasheet SLOS099H (March 2023), section 5 Pin Configuration and Functions, Figure 5-1 and Table 5-1 (D, P, PS package top view, p. 3); sections 6.1, 6.3, 6.5
4. Pinout item `ne5534` (NE5534 (DIP-8)), record `documentation/ecalc-sources/pinouts/discretes/ne5534.md`, maker documents: Texas Instruments NE5534, NE5534A, SA5534, SA5534A datasheet SLOS070D (November 2014), section 6 Pin Configuration and Functions (D, P, PS package top view, p. 3); sections 7.1, 7.3, 7.5, 7.6
5. Pinout item `lm358` (LM358 (DIP-8)), record `documentation/ecalc-sources/pinouts/discretes/lm358.md`, maker documents: Texas Instruments LM158, LM258, LM2904, LM358 datasheet SLOS068AB (October 2024), section 4, Figure 4-1 and Table 4-1; Texas Instruments TL07xx datasheet SLOS080W (July 2025), Figure 4-5 and Table 4-3; Texas Instruments NE5532x datasheet SLOS075K (December 2025), Figure 4-1 and Pin Functions
6. Pinout item `tl072` (TL072 / TL082 (DIP-8)), record `documentation/ecalc-sources/pinouts/discretes/tl072.md`, maker documents: Texas Instruments TL07xx datasheet SLOS080W (July 2025), section 4, Figure 4-5 and Table 4-3; Texas Instruments TL08xx datasheet SLOS081O (September 2025), section 4, Figure 4-5 and Table 4-3
7. Pinout item `tl082` (TL082 (DIP-8)), record `documentation/ecalc-sources/pinouts/discretes/tl082.md`, maker documents: Texas Instruments TL08xx datasheet SLOS081O (September 2025), section 4, Figure 4-5 and Table 4-3 (TL082x D, DDF, DGK, JG, P, PS, PW); sections 5.1, 5.3, 5.8, 5.9
8. Pinout item `ne5532` (NE5532 (DIP-8)), record `documentation/ecalc-sources/pinouts/discretes/ne5532.md`, maker documents: Texas Instruments NE5532x, SA5532x datasheet SLOS075K (December 2025), section 4, Figure 4-1 and Pin Functions, sections 5.1 and 5.3; cross-checked against onsemi NE5532/D Rev. 2 (September 2013), page 1, pin connections (N, D8 packages)
9. Pinout item `lm833` (LM833 (DIP-8)), record `documentation/ecalc-sources/pinouts/discretes/lm833.md`, maker documents: Texas Instruments LM833 datasheet SLOS481B (October 2014), section 6 Pin Configuration and Functions (D, DGK, P package top view, p. 3); sections 7.1, 7.3, 7.5, 7.6
10. Pinout item `mcp6002` (MCP6002 (DIP-8)), record `documentation/ecalc-sources/pinouts/discretes/mcp6002.md`, maker documents: Microchip MCP6001/1R/1U/2/4 datasheet DS20001733L (2020), page 1 Package Types (MCP6002, 8-lead PDIP, SOIC, MSOP); page 3 absolute maximum ratings and DC electrical specifications; page 4 AC electrical specifications; page 11 Table 3-1
11. Pinout item `lm324` (LM324 (DIP-14)), record `documentation/ecalc-sources/pinouts/discretes/lm324.md`, maker documents: Texas Instruments LM124, LM224, LM324, LM2902 datasheet SLOS066AE (September 2025), section 5, Figure 5-1 and Table 5-1
12. Pinout item `tl074` (TL074 (DIP-14)), record `documentation/ecalc-sources/pinouts/discretes/tl074.md`, maker documents: Texas Instruments TL07xx datasheet SLOS080W (July 2025), section 4, Figure 4-8 and Table 4-6 (TL074x D, N, NS, PW packages); sections 5.1, 5.3, 5.8, 5.9
13. Pinout item `tl084` (TL084 (DIP-14)), record `documentation/ecalc-sources/pinouts/discretes/tl084.md`, maker documents: Texas Instruments TL08xx datasheet SLOS081O (September 2025), section 4, Figure 4-7 and Table 4-5 (TL084x D, N, NS, PW, J, DYY); sections 5.1, 5.3, 5.8, 5.9

## Choices and omissions
Comparators are not included (see above). The audio power amplifiers (LM1875, TDA2030, TDA2050, LM386, TDA2822) are not op-amps and are not in the table.
