# xref_mosfets — Replacement types: MOSFETs / Ersatztypen: MOSFETs

Kind: derived from catalog data (no new measurements): every number restates a key datum of the pinout page named in the Rows table; the comparison itself is by the authors
Guide-value note needed: yes (ratings of different parts are stated under different conditions; always check the data sheet of the actual part)

## Columns
| id | meaning (en) | Bedeutung (de) | unit | numeric? |
|---|---|---|---|---|
| part | Part | Bauteil | – | no (text) |
| substitutes | Substitutes (own comparison) | Ersatztypen (eigener Vergleich) | – | no (text) |
| pins | Pins, left to right | Pins, von links nach rechts | – | no (text) |
| package | Case | Gehäuse | – | no (text) |
| type | Channel | Kanal | – | no (text) |
| vmax | Max. voltage (VDS) | Max. Spannung (VDS) | V | yes (dim voltage) |
| imax | Max. current (ID) | Max. Strom (ID) | A | yes (dim current) |
| ptot | Max. power (Ptot) | Max. Verlustleistung (Ptot) | W | yes (dim power) |
| rds_on | RDS(on) (max., else typ.; at the highest gate voltage listed) | RDS(on) (max., sonst typ.; bei der höchsten genannten Gate-Spannung) | Ω | yes (dim resistance) |
| vgs_th | VGS(th) (max., else typ.) | VGS(th) (max., sonst typ.) | V | yes (dim voltage) |
| logic | Logic level (RDS(on) at 5 V or less) | Logic-Level (RDS(on) bei höchstens 5 V) | – | no (text) |
| remark | Remark | Hinweis | – | no (text) |

## How the cells are derived
Each row is one part (a pinout item, or one variant of an item). `vmax`, `imax` and `ptot` are the first spec of the parameters vceo | vds | vrrm | vin_max | vdrm (voltage), ic | id | if_av | if_dc | it_rms | iout (current) and ptot (power) of the part's effective specs (variant specs merged over the item specs), value = max, else typ, else min; where the page lists a parameter under several conditions the first listed one counts (for example Ptot of the SOT-23 transistors on FR-5, not on alumina). `pins` are the pin names in the order of the drawing list of the page (`shape.pins`), the pin `case` of the TO-3 written as `case`; `package` is the case named in the item name.
`rds_on` is the value (max., else typ.) of the RDS(on) spec with the highest gate voltage magnitude (10 V for most parts; the gate voltage is no column, the test reads it from the condition); `vgs_th` the first VGS(th) spec (max., else typ., else min.); `logic` is yes when any RDS(on) spec is given at a gate voltage of 5 V or less. This differs from the plain "logic level" in the type text of some pages (see Data notes).

## Substitutes
Generated from the columns, then ordered by closeness of the ratings; the other-package pairs and the first entries of pins differ are curated. Vocabulary (fixed, en / de): pin-compatible / pinkompatibel = same case, same pin order, same polarity or class, every rating (vmax, imax, ptot) at least as high where both are known; pins differ / andere Pinfolge = same case and class but another pin order, both orders named; other package / anderes Gehäuse = other case (curated pairs, vmax and imax at least as high), case and pin order named; lower rating / geringerer Grenzwert = same case and pin order with at least one rating lower, none below 40 %, the lower value named. At most two pin-compatible parts, two pin-differ parts, one other-package part and one lower-rating part per row. Only parts that are rows of the same table are named. For transistors a part with more than three times the voltage rating is not listed as pin-compatible. For MOSFETs pin-compatible also needs the same logic-level class and no higher RDS(on) at the same gate voltage.

## Rows
| part | pinout item | variant | pins | substitutes (en) |
|---|---|---|---|---|
| 2N7000 | q2n7000 | – | S-G-D | BS170 – pins differ (D-G-S instead of S-G-D) |
| BS170 | bs170 | – | D-G-S | 2N7000 – pins differ (S-G-D instead of D-G-S) |
| 2N7002 | q2n7002 | – | G-S-D | 2N7000 – other package (TO-92, S-G-D); BSS138 – lower rating (50 V instead of 60 V) |
| BSS138 | bss138 | – | G-S-D | AO3400A – lower rating (30 V instead of 50 V) |
| BSS84 | bss84 | – | G-S-D | AO3401A – lower rating (30 V instead of 50 V) |
| AO3400A | ao3400 | – | G-S-D | IRLML2502 – lower rating (20 V instead of 30 V) |
| AO3401A | ao3401 | – | G-S-D | – |
| Si2302CDS | si2302 | – | G-S-D | IRLML2502 – pin-compatible; AO3400A – pin-compatible |
| IRLML2502 | irlml2502 | – | G-S-D | AO3400A – pin-compatible |
| IRLZ44N | irlz44n | – | G-D-S | STP55NF06L – lower rating (95 W instead of 110 W) |
| IRFZ44N | irfz44n | – | G-D-S | IRF3205 – pin-compatible; IRLB8721 – lower rating (30 V instead of 55 V) |
| IRF3205 | irf3205 | – | G-D-S | – |
| IRF540N | irf540n | – | G-D-S | FQP30N06L – lower rating (60 V instead of 100 V) |
| IRF520N | irf520n | – | G-D-S | IRF540N – pin-compatible; FQP30N06L – lower rating (60 V instead of 100 V) |
| IRF740 | irf740 | – | G-D-S | – |
| IRF840 | irf840 | – | G-D-S | IRF740 – lower rating (400 V instead of 500 V) |
| IRF9540N | irf9540n | – | G-D-S | FQP27P06 – lower rating (60 V instead of 100 V) |
| IRF4905 | irf4905 | – | G-D-S | – |
| IRLB8721 | irlb8721 | – | G-D-S | – |
| FQP30N06L | fqp30n06l | – | G-D-S | STP55NF06L – pin-compatible; IRLZ44N – lower rating (55 V instead of 60 V) |
| FQP27P06 | fqp27p06 | – | G-D-S | IRF4905 – lower rating (55 V instead of 60 V) |
| STP55NF06L | stp55nf06l | – | G-D-S | IRLB8721 – lower rating (30 V instead of 60 V) |
| IRFP250N | irfp250n | – | G-D-S | IRFP260N – pin-compatible |
| IRFP260N | irfp260n | – | G-D-S | – |
| AOD4184A | aod4184 | – | G-S-D | – |

## Sources
1. Pinout item `q2n7000` (2N7000 (TO-92)), record `documentation/ecalc-sources/pinouts/discretes/q2n7000.md`, maker documents: onsemi 2N7000/D Rev. 8 (April 2011), PDF page 2 (case 29 style 22, marking diagram and pin assignment: 1 Source, 2 Gate, 3 Drain), page 3 (electrical characteristics)
2. Pinout item `bs170` (BS170 (TO-92)), record `documentation/ecalc-sources/pinouts/discretes/bs170.md`, maker documents: onsemi BS170/D Rev. 7 (November 2017), PDF page 1 (case 29 style 30, marking diagram and pin assignment: 1 Drain, 2 Gate, 3 Source), page 2 (electrical characteristics)
3. Pinout item `q2n7002` (2N7002 (SOT-23)), record `documentation/ecalc-sources/pinouts/discretes/q2n7002.md`, maker documents: Diodes Incorporated 2N7002 datasheet DS11303 Rev. 40-2 (July 2024), PDF page 1 (SOT23 top view with D, G, S pads, marking K72), page 2 (ratings and electrical characteristics)
4. Pinout item `bss138` (BSS138 (SOT-23)), record `documentation/ecalc-sources/pinouts/discretes/bss138.md`, maker documents: onsemi BSS138/D Rev. 7 (April 2024), PDF page 1 (SOT-23-3 case 318-08, marking SS, pin table 1 Gate, 2 Source, 3 Drain), pages 2 and 3 (ratings and electrical characteristics)
5. Pinout item `bss84` (BSS84 (SOT-23)), record `documentation/ecalc-sources/pinouts/discretes/bss84.md`, maker documents: onsemi BSS84/D Rev. 5 (October 2021), PDF page 1 (SOT-23-3 case 318-08, marking SP, pin table 1 Gate, 2 Source, 3 Drain), pages 2 and 3 (ratings and electrical characteristics)
6. Pinout item `ao3400` (AO3400A (SOT-23)), record `documentation/ecalc-sources/pinouts/discretes/ao3400.md`, maker documents: Alpha & Omega Semiconductor AO3400A datasheet Rev 3.1 (July 2023), page 1 (SOT23 top and bottom view, D, G, S, maximum ratings), page 2 (electrical characteristics)
7. Pinout item `ao3401` (AO3401A (SOT-23)), record `documentation/ecalc-sources/pinouts/discretes/ao3401.md`, maker documents: Alpha & Omega Semiconductor AO3401A datasheet Rev 3.1 (December 2023), page 1 (SOT23 top and bottom view, D, G, S, maximum ratings), page 2 (electrical characteristics)
8. Pinout item `si2302` (Si2302CDS (SOT-23)), record `documentation/ecalc-sources/pinouts/discretes/si2302.md`, maker documents: Vishay Siliconix Si2302CDS datasheet S12-2336-Rev. D (1 October 2012), document number 68645, page 1 (SOT-23 top view: 1 G, 2 S, 3 D; marking code N2; absolute maximum ratings), page 2 (specifications)
9. Pinout item `irlml2502` (IRLML2502 (SOT-23)), record `documentation/ecalc-sources/pinouts/discretes/irlml2502.md`, maker documents: International Rectifier (Infineon) IRLML2502PbF datasheet dated 24 April 2014, page 1 (Micro3 symbol: 1 gate, 2 source, 3 drain; absolute maximum ratings), page 2 (electrical characteristics), page 7 (package outline TO-236AB)
10. Pinout item `irlz44n` (IRLZ44N (TO-220)), record `documentation/ecalc-sources/pinouts/discretes/irlz44n.md`, maker documents: Infineon IRLZ44NPbF datasheet Rev. 2.1 (12 August 2026), page 1 (pin legend Gate, Drain, Source and TO-220 picture, absolute maximum ratings), page 2 (electrical characteristics)
11. Pinout item `irfz44n` (IRFZ44N (TO-220)), record `documentation/ecalc-sources/pinouts/discretes/irfz44n.md`, maker documents: Infineon IRFZ44NPbF datasheet Rev. 2.1 (11 August 2026), page 1 (pin legend Gate, Drain, Source and TO-220 picture, absolute maximum ratings), page 2 (electrical characteristics)
12. Pinout item `irf3205` (IRF3205 (TO-220)), record `documentation/ecalc-sources/pinouts/discretes/irf3205.md`, maker documents: Infineon IRF3205PbF datasheet Rev. 2.1 (21 July 2026), page 1 (pin legend Gate, Drain, Source and TO-220 picture, absolute maximum ratings), page 2 (electrical characteristics)
13. Pinout item `irf540n` (IRF540N / IRLZ44N (TO-220)), record `documentation/ecalc-sources/pinouts/discretes/irf540n.md`, maker documents: Infineon IRF540NPbF datasheet Rev. 2.1 (24 July 2026), page 1 (symbol, TO-220 picture, legend) and page 8 (TO-220 package outline); Infineon IRLZ44NPbF datasheet Rev. 2.1 (12 August 2026), page 1
14. Pinout item `irf520n` (IRF520N (TO-220)), record `documentation/ecalc-sources/pinouts/discretes/irf520n.md`, maker documents: Infineon IRF520NPbF datasheet Rev. 2.1 (24 July 2026), page 1 (pin legend Gate, Drain, Source and TO-220 picture, absolute maximum ratings), page 2 (electrical characteristics)
15. Pinout item `irf740` (IRF740 (TO-220)), record `documentation/ecalc-sources/pinouts/discretes/irf740.md`, maker documents: Vishay IRF740 datasheet S21-0853-Rev. D (16 August 2021), page 1 (TO-220AB with G, D, S, absolute maximum ratings), page 2 (specifications)
16. Pinout item `irf840` (IRF840 (TO-220)), record `documentation/ecalc-sources/pinouts/discretes/irf840.md`, maker documents: Vishay IRF840 datasheet S21-0883-Rev. E (30 August 2021), page 1 (TO-220AB with G, D, S, absolute maximum ratings), page 2 (specifications)
17. Pinout item `irf9540n` (IRF9540N (TO-220)), record `documentation/ecalc-sources/pinouts/discretes/irf9540n.md`, maker documents: Infineon IRF9540NPbF datasheet PD-94790A (dated 23 January 2004), page 1 (absolute maximum ratings), page 2 (electrical characteristics), page 8 (TO-220AB lead assignments: 1 Gate, 2 Drain, 3 Source, 4 Drain)
18. Pinout item `irf4905` (IRF4905 (TO-220)), record `documentation/ecalc-sources/pinouts/discretes/irf4905.md`, maker documents: Infineon IRF4905PbF datasheet Rev. 2.1 (8 April 2026), page 1 (pin figure: Gate Pin 1, Drain Pin 2 and tab, Source Pin 3; absolute maximum ratings), page 2 (electrical characteristics)
19. Pinout item `irlb8721` (IRLB8721 (TO-220)), record `documentation/ecalc-sources/pinouts/discretes/irlb8721.md`, maker documents: Infineon IRLB8721PbF datasheet PD-97390 (dated 22 April 2009), page 1 (TO-220AB picture and table G Gate, D Drain, S Source; absolute maximum ratings), page 2 (static and dynamic characteristics)
20. Pinout item `fqp30n06l` (FQP30N06L (TO-220)), record `documentation/ecalc-sources/pinouts/discretes/fqp30n06l.md`, maker documents: Fairchild/onsemi FQP30N06L datasheet Rev. C1 (November 2013), PDF page 2 (page 1 of the Fairchild sheet: TO-220 pin figure G D S, absolute maximum ratings), PDF page 3 (electrical characteristics)
21. Pinout item `fqp27p06` (FQP27P06 (TO-220)), record `documentation/ecalc-sources/pinouts/discretes/fqp27p06.md`, maker documents: onsemi FQP27P06 datasheet Rev. 4 (October 2024), PDF page 1 (TO-220-3LD case 340AT, pin figure G D S, absolute maximum ratings), PDF page 2 (electrical characteristics)
22. Pinout item `stp55nf06l` (STP55NF06L (TO-220)), record `documentation/ecalc-sources/pinouts/discretes/stp55nf06l.md`, maker documents: STMicroelectronics STP55NF06L datasheet Rev 4 (November 2006), page 1 (TO-220 pinout picture and internal schematic G(1), D(TAB or 2), S(3); order codes and marking P55NF06L), page 3 (Table 1 absolute maximum ratings), page 4 (Table 3 on/off states), page 5 (Table 4 dynamic)
23. Pinout item `irfp250n` (IRFP250N (TO-247)), record `documentation/ecalc-sources/pinouts/discretes/irfp250n.md`, maker documents: Infineon IRFP250NPbF datasheet Rev. 2.1 (8 October 2024), page 1 (symbol figure Gate Pin 1, Drain Pin 2 and Tab, Source Pin 3, TO-247AC picture; absolute maximum ratings), page 2 (electrical characteristics)
24. Pinout item `irfp260n` (IRFP260N (TO-247)), record `documentation/ecalc-sources/pinouts/discretes/irfp260n.md`, maker documents: Infineon IRFP260NPbF datasheet Rev. 2.1 (8 October 2024), page 1 (symbol figure Gate Pin 1, Drain Pin 2 and Tab, Source Pin 3, TO-247AC picture; absolute maximum ratings), page 2 (electrical characteristics)
25. Pinout item `aod4184` (AOD4184A (TO-252)), record `documentation/ecalc-sources/pinouts/discretes/aod4184.md`, maker documents: Alpha & Omega Semiconductor AOD4184A datasheet Rev1.0 (September 2023), page 1 (TO252 DPAK top and bottom view, D, S, G, absolute maximum ratings), page 2 (electrical characteristics)

## Choices and omissions
All MOSFETs with key data are in the table.
