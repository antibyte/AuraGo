# xref_bjt_power — Replacement types: power transistors and Darlingtons / Ersatztypen: Leistungstransistoren und Darlington-Transistoren

Kind: derived from catalog data (no new measurements): every number restates a key datum of the pinout page named in the Rows table; the comparison itself is by the authors
Guide-value note needed: yes (ratings of different parts are stated under different conditions; always check the data sheet of the actual part)

## Columns
| id | meaning (en) | Bedeutung (de) | unit | numeric? |
|---|---|---|---|---|
| part | Part | Bauteil | – | no (text) |
| substitutes | Substitutes (own comparison) | Ersatztypen (eigener Vergleich) | – | no (text) |
| pins | Pins, left to right | Pins, von links nach rechts | – | no (text) |
| package | Case | Gehäuse | – | no (text) |
| type | Polarity | Polarität | – | no (text) |
| vmax | Max. voltage (VCEO) | Max. Spannung (VCEO) | V | yes (dim voltage) |
| imax | Max. current (IC) | Max. Strom (IC) | A | yes (dim current) |
| ptot | Max. power (Ptot) | Max. Verlustleistung (Ptot) | W | yes (dim power) |
| hfe | Min. hFE (first test condition on the part's page) | Min. hFE (erste Messbedingung der Seite) | – | yes (dim number) |
| ft | Transition frequency fT (typ., else min.) | Transitfrequenz fT (typ., sonst min.) | Hz | yes (dim frequency) |
| remark | Remark | Hinweis | – | no (text) |

## How the cells are derived
Each row is one part (a pinout item, or one variant of an item). `vmax`, `imax` and `ptot` are the first spec of the parameters vceo | vds | vrrm | vin_max | vdrm (voltage), ic | id | if_av | if_dc | it_rms | iout (current) and ptot (power) of the part's effective specs (variant specs merged over the item specs), value = max, else typ, else min; where the page lists a parameter under several conditions the first listed one counts (for example Ptot of the SOT-23 transistors on FR-5, not on alumina). `pins` are the pin names in the order of the drawing list of the page (`shape.pins`), the pin `case` of the TO-3 written as `case`; `package` is the case named in the item name.
`hfe` is the minimum of the first hFE spec (its test current IC is on the pinout page and varies from 1 mA to 4 A; there is no separate column, to keep the table narrow); `ft` is the typ. value of the first fT spec, else min., else max.

## Substitutes
Generated from the columns, then ordered by closeness of the ratings; the other-package pairs and the first entries of pins differ are curated. Vocabulary (fixed, en / de): pin-compatible / pinkompatibel = same case, same pin order, same polarity or class, every rating (vmax, imax, ptot) at least as high where both are known; pins differ / andere Pinfolge = same case and class but another pin order, both orders named; other package / anderes Gehäuse = other case (curated pairs, vmax and imax at least as high), case and pin order named; lower rating / geringerer Grenzwert = same case and pin order with at least one rating lower, none below 40 %, the lower value named. At most two pin-compatible parts, two pin-differ parts, one other-package part and one lower-rating part per row. Only parts that are rows of the same table are named. For transistors a part with more than three times the voltage rating is not listed as pin-compatible.

## Rows
| part | pinout item | variant | pins | substitutes (en) |
|---|---|---|---|---|
| TIP31C | tip31c | – | B-C-E | TIP41C – pin-compatible |
| TIP32C | tip32c | – | B-C-E | TIP42C – pin-compatible |
| TIP41C | tip41c | – | B-C-E | MJE13005 – lower rating (4 A instead of 6 A) |
| TIP42C | tip42c | – | B-C-E | TIP32C – lower rating (3 A instead of 6 A) |
| TIP120 | tip120 | tip120 | B-C-E | TIP121 – pin-compatible; TIP122 – pin-compatible |
| TIP121 | tip120 | tip121 | B-C-E | TIP122 – pin-compatible; TIP120 – lower rating (60 V instead of 80 V) |
| TIP122 | tip120 | tip122 | B-C-E | TIP121 – lower rating (80 V instead of 100 V) |
| TIP125 | tip125 | tip125 | B-C-E | TIP126 – pin-compatible; TIP127 – pin-compatible |
| TIP126 | tip125 | tip126 | B-C-E | TIP127 – pin-compatible; TIP125 – lower rating (60 V instead of 80 V) |
| TIP127 | tip125 | tip127 | B-C-E | TIP126 – lower rating (80 V instead of 100 V) |
| TIP3055 | tip3055 | – | B-C-E | 2N3055 – other package (TO-3, B-E-case) |
| TIP2955 | tip2955 | – | B-C-E | MJ2955 – other package (TO-3, B-E-case) |
| BD135 | bd139 | bd135 | E-C-B | BD137 – pin-compatible; BD139 – pin-compatible; 2SD882 – lower rating (30 V instead of 45 V) |
| BD137 | bd139 | bd137 | E-C-B | BD139 – pin-compatible; BD135 – lower rating (45 V instead of 60 V) |
| BD139 | bd139 | bd139 | E-C-B | BD137 – lower rating (60 V instead of 80 V) |
| BD136 | bd140 | bd136 | E-C-B | BD138 – pin-compatible; BD140 – pin-compatible; 2SB772 – lower rating (30 V instead of 45 V) |
| BD138 | bd140 | bd138 | E-C-B | BD140 – pin-compatible; BD136 – lower rating (45 V instead of 60 V) |
| BD140 | bd140 | bd140 | E-C-B | BD138 – lower rating (60 V instead of 80 V) |
| 2SD882 | q2sd882 | – | E-C-B | BD135 – lower rating (1.5 A instead of 3 A) |
| 2SB772 | q2sb772 | – | E-C-B | BD136 – lower rating (1.5 A instead of 3 A) |
| MJE13005 | mje13005 | – | B-C-E | MJE13007 – pin-compatible |
| MJE13007 | mje13007 | – | B-C-E | MJE13005 – lower rating (4 A instead of 8 A) |
| 2N3055 | q2n3055 | – | B-E-case | TIP3055 – other package (TO-247, B-C-E) |
| MJ2955 | mj2955 | – | B-E-case | TIP2955 – other package (TO-247, B-C-E) |
| 2SC5200 | q2sc5200 | – | B-C-E | – |

## Sources
1. Pinout item `tip31c` (TIP31C (TO-220)), record `documentation/ecalc-sources/pinouts/discretes/tip31c.md`, maker documents: onsemi TIP31C/D Rev. 2 (November 2017), PDF page 2 (TO-220 picture: 1.Base 2.Collector 3.Emitter), absolute maximum ratings, electrical characteristics and thermal characteristics (PDF pages 2 and 3)
2. Pinout item `tip32c` (TIP32C (TO-220)), record `documentation/ecalc-sources/pinouts/discretes/tip32c.md`, maker documents: onsemi TIP32C/D Rev. 2 (November 2017), PDF page 2 (TO-220 picture: 1.Base 2.Collector 3.Emitter), absolute maximum ratings, electrical characteristics and thermal characteristics (PDF pages 2 and 3)
3. Pinout item `tip41c` (TIP41C (TO-220)), record `documentation/ecalc-sources/pinouts/discretes/tip41c.md`, maker documents: onsemi TIP41C/D Rev. 2 (November 2017), PDF page 1 (TO-220 picture: 1.Base 2.Collector 3.Emitter, absolute maximum ratings), PDF page 2 (thermal and electrical characteristics)
4. Pinout item `tip42c` (TIP42C (TO-220)), record `documentation/ecalc-sources/pinouts/discretes/tip42c.md`, maker documents: onsemi TIP42C/D Rev. 2 (November 2017), PDF page 2 (TO-220 picture: 1.Base 2.Collector 3.Emitter, absolute maximum ratings), PDF page 3 (thermal and electrical characteristics)
5. Pinout item `tip120` (TIP120 / TIP121 / TIP122 (TO-220)), record `documentation/ecalc-sources/pinouts/discretes/tip120.md`, maker documents: onsemi TIP120/D Rev. 10 (June 2024), page 1 (picture and legend, TO-220AB CASE 221A STYLE 1) and PDF page 8 (case 221A outline)
6. Pinout item `tip125` (TIP125 (TO-220)), record `documentation/ecalc-sources/pinouts/discretes/tip125.md`, maker documents: onsemi TIP120/D Rev. 10 (June 2024), page 1 (picture and legend, TO-220AB CASE 221A STYLE 1: 1 Base, 2 Collector, 3 Emitter, 4 Collector), PDF page 2 (maximum ratings, electrical characteristics)
7. Pinout item `tip3055` (TIP3055 (TO-247)), record `documentation/ecalc-sources/pinouts/discretes/tip3055.md`, maker documents: onsemi TIP3055/D Rev. 8 (June 2024), page 1 (maximum ratings, marking diagrams with legend 1 BASE 2 COLLECTOR 3 EMITTER for TO-218 case 340D and TO-247 case 340L), PDF page 2 (electrical characteristics)
8. Pinout item `tip2955` (TIP2955 (TO-247)), record `documentation/ecalc-sources/pinouts/discretes/tip2955.md`, maker documents: onsemi TIP3055/D Rev. 8 (June 2024), page 1 (maximum ratings, marking diagrams with legend 1 BASE 2 COLLECTOR 3 EMITTER for TO-218 case 340D and TO-247 case 340L), PDF page 2 (electrical characteristics)
9. Pinout item `bd139` (BD139 (TO-126)), record `documentation/ecalc-sources/pinouts/discretes/bd139.md`, maker documents: onsemi BD139/D Rev. 3 (April 2026), PDF page 1 (legend 1. Emitter 2.Collector 3.Base, TO-126-3LD case 340AS, absolute maximum ratings), PDF page 2 (electrical characteristics); ST BD135-BD136-BD139-BD140 Rev 5 (May 2008), page 1 Figure 1, page 3 Table 2, page 4 Table 4
10. Pinout item `bd140` (BD140 (TO-126)), record `documentation/ecalc-sources/pinouts/discretes/bd140.md`, maker documents: onsemi BD136 / BD138 / BD140 Rev. 3 (July 2025), PDF page 2 (legend 1. Emitter 2.Collector 3.Base), PDF page 3 (absolute maximum ratings, electrical characteristics); ST BD135-BD136-BD139-BD140 Rev 5 (May 2008), page 1 Figure 1, page 3 Table 2, page 4 Table 4
11. Pinout item `q2sd882` (2SD882 (TO-126)), record `documentation/ecalc-sources/pinouts/discretes/q2sd882.md`, maker documents: ST 2SD882 Rev 3 (October 2007), page 1 (Figure 1 internal schematic with lead numbers and SOT-32 (TO-126) picture), page 2 (Table 2), page 3 (Table 4)
12. Pinout item `q2sb772` (2SB772 (TO-126)), record `documentation/ecalc-sources/pinouts/discretes/q2sb772.md`, maker documents: ST 2SB772 Rev 3 (October 2007), page 1 (Figure 1 internal schematic with lead numbers and SOT-32 (TO-126) picture), page 2 (Table 2), page 3 (Table 4)
13. Pinout item `mje13005` (MJE13005 (TO-220)), record `documentation/ecalc-sources/pinouts/discretes/mje13005.md`, maker documents: onsemi MJE13005/D Rev. 9 (August 2010), page 1 (maximum ratings, marking diagram, case 221A-09 style 1), PDF page 2 (electrical characteristics); lead order from case 221A style 1 as printed in onsemi MJE13007/D Rev. 10 and TIP120/D Rev. 10
14. Pinout item `mje13007` (MJE13007 (TO-220)), record `documentation/ecalc-sources/pinouts/discretes/mje13007.md`, maker documents: onsemi MJE13007/D Rev. 10 (April 2025), page 1 (maximum ratings, legend 1 BASE 2,4 COLLECTOR 3 EMITTER, case 221A style 1), PDF page 2 (electrical characteristics)
15. Pinout item `q2n3055` (2N3055 (TO-3)), record `documentation/ecalc-sources/pinouts/discretes/q2n3055.md`, maker documents: onsemi 2N3055/D Rev. 7 (October 2024), page 1 (ratings, ordering: TO-204AA CASE 1-07 STYLE 1), PDF page 4 (case outline 1-07 with bottom view, STYLE 1: pin 1 base, pin 2 emitter, case collector), PDF page 2 (electrical characteristics)
16. Pinout item `mj2955` (MJ2955 (TO-3)), record `documentation/ecalc-sources/pinouts/discretes/mj2955.md`, maker documents: onsemi 2N3055/D Rev. 7 (October 2024), page 1 (ratings, ordering: TO-204AA CASE 1-07 STYLE 1), PDF page 4 (case outline 1-07 with bottom view, STYLE 1: pin 1 base, pin 2 emitter, case collector), PDF page 2 (electrical characteristics)
17. Pinout item `q2sc5200` (2SC5200 (TO-264)), record `documentation/ecalc-sources/pinouts/discretes/q2sc5200.md`, maker documents: ST 2SC5200 Doc ID 16310 Rev 1 (September 2009, preliminary data, obsolete), page 1 (Figure 1 internal schematic with lead numbers and TO-264 picture), page 2 (Table 2), page 3 (Table 4)

## Choices and omissions
All parts with key data on the power-transistor pages are in the table.
