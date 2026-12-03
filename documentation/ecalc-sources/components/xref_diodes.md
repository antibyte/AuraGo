# xref_diodes — Replacement types: diodes / Ersatztypen: Dioden

Kind: derived from catalog data (no new measurements): every number restates a key datum of the pinout page named in the Rows table; the comparison itself is by the authors
Guide-value note needed: yes (ratings of different parts are stated under different conditions; always check the data sheet of the actual part)

## Columns
| id | meaning (en) | Bedeutung (de) | unit | numeric? |
|---|---|---|---|---|
| part | Part | Bauteil | – | no (text) |
| substitutes | Substitutes (own comparison) | Ersatztypen (eigener Vergleich) | – | no (text) |
| pins | Pins, left to right | Pins, von links nach rechts | – | no (text) |
| package | Case | Gehäuse | – | no (text) |
| type | Class | Klasse | – | no (text) |
| vmax | Max. voltage (VRRM) | Max. Spannung (VRRM) | V | yes (dim voltage) |
| imax | Max. current (IF(AV)) | Max. Strom (IF(AV)) | A | yes (dim current) |
| ptot | Max. power (Ptot) | Max. Verlustleistung (Ptot) | W | yes (dim power) |
| vf | Forward voltage VF (max., at the highest listed IF up to the rated current) | Durchlassspannung VF (max., beim höchsten genannten IF bis zum Nennstrom) | V | yes (dim voltage) |
| trr | Reverse recovery time trr | Sperrverzugszeit trr | s | yes (dim time) |
| remark | Remark | Hinweis | – | no (text) |

## How the cells are derived
Each row is one part (a pinout item, or one variant of an item). `vmax`, `imax` and `ptot` are the first spec of the parameters vceo | vds | vrrm | vin_max | vdrm (voltage), ic | id | if_av | if_dc | it_rms | iout (current) and ptot (power) of the part's effective specs (variant specs merged over the item specs), value = max, else typ, else min; where the page lists a parameter under several conditions the first listed one counts (for example Ptot of the SOT-23 transistors on FR-5, not on alumina). `pins` are the pin names in the order of the drawing list of the page (`shape.pins`), the pin `case` of the TO-3 written as `case`; `package` is the case named in the item name.
`vf` is the maximum VF at the highest test current IF that is not above `imax` (without `imax`: the highest listed; equal currents: the higher value), its test current is on the pinout page; `trr` the first trr spec (max., else typ.).

## Substitutes
Generated from the columns, then ordered by closeness of the ratings; the other-package pairs and the first entries of pins differ are curated. Vocabulary (fixed, en / de): pin-compatible / pinkompatibel = same case, same pin order, same polarity or class, every rating (vmax, imax, ptot) at least as high where both are known; pins differ / andere Pinfolge = same case and class but another pin order, both orders named; other package / anderes Gehäuse = other case (curated pairs, vmax and imax at least as high), case and pin order named; lower rating / geringerer Grenzwert = same case and pin order with at least one rating lower, none below 40 %, the lower value named. At most two pin-compatible parts, two pin-differ parts, one other-package part and one lower-rating part per row. Only parts that are rows of the same table are named. Diodes only count as substitutes within their class (the type column).

## Rows
| part | pinout item | variant | pins | substitutes (en) |
|---|---|---|---|---|
| 1N4148 | d1n4148 | d1n4148 | A-K | 1N914 – pin-compatible; 1N4148W – other package (SOD-123, A-K) |
| 1N914 | d1n4148 | d1n914 | A-K | 1N4148 – lower rating (150 mA instead of 200 mA) |
| 1N4148W | d1n4148w | – | A-K | – |
| BAV99 | bav99 | – | A1-K2-K1/A2 | – |
| BAT54 | bat54 | bat54 | A-NC-K | – |
| BAT54A | bat54 | bat54a | K1-K2-A | – |
| BAT54C | bat54 | bat54c | A1-A2-K | – |
| BAT54S | bat54 | bat54s | A1-K2-K1/A2 | – |
| 1N4001 | d1n4007 | d1n4001 | A-K | 1N4002 – pin-compatible; 1N4003 – pin-compatible; M1 – other package (SMA, A-K) |
| 1N4002 | d1n4007 | d1n4002 | A-K | 1N4003 – pin-compatible; 1N4004 – pin-compatible; 1N4001 – lower rating (50 V instead of 100 V) |
| 1N4003 | d1n4007 | d1n4003 | A-K | 1N4004 – pin-compatible; 1N4005 – pin-compatible; 1N4002 – lower rating (100 V instead of 200 V) |
| 1N4004 | d1n4007 | d1n4004 | A-K | 1N4005 – pin-compatible; 1N4006 – pin-compatible; M4 – other package (SMA, A-K); 1N4003 – lower rating (200 V instead of 400 V) |
| 1N4005 | d1n4007 | d1n4005 | A-K | 1N4006 – pin-compatible; 1N4007 – pin-compatible; 1N4004 – lower rating (400 V instead of 600 V) |
| 1N4006 | d1n4007 | d1n4006 | A-K | 1N4007 – pin-compatible; 1N4005 – lower rating (600 V instead of 800 V) |
| 1N4007 | d1n4007 | d1n4007 | A-K | M7 – other package (SMA, A-K); 1N4006 – lower rating (800 V instead of 1000 V) |
| 1N5400 | d1n5408 | d1n5400 | A-K | 1N5404 – pin-compatible; 1N5406 – pin-compatible |
| 1N5404 | d1n5408 | d1n5404 | A-K | 1N5406 – pin-compatible; 1N5408 – pin-compatible |
| 1N5406 | d1n5408 | d1n5406 | A-K | 1N5408 – pin-compatible; 1N5404 – lower rating (400 V instead of 600 V) |
| 1N5408 | d1n5408 | d1n5408 | A-K | 1N5406 – lower rating (600 V instead of 1000 V) |
| M1 | m7 | m1 | A-K | M4 – pin-compatible; M7 – pin-compatible; 1N4001 – other package (DO-41, A-K) |
| M4 | m7 | m4 | A-K | M7 – pin-compatible; 1N4004 – other package (DO-41, A-K) |
| M7 | m7 | m7 | A-K | 1N4007 – other package (DO-41, A-K); M4 – lower rating (400 V instead of 1000 V) |
| UF4001 | uf4007 | uf4001 | A-K | UF4004 – pin-compatible; UF4007 – pin-compatible |
| UF4004 | uf4007 | uf4004 | A-K | UF4007 – pin-compatible |
| UF4007 | uf4007 | uf4007 | A-K | UF4004 – lower rating (400 V instead of 1000 V) |
| 1N5817 | d1n5819 | d1n5817 | A-K | 1N5818 – pin-compatible; 1N5819 – pin-compatible; SS12 – other package (SMA, A-K) |
| 1N5818 | d1n5819 | d1n5818 | A-K | 1N5819 – pin-compatible; SS14 – other package (SMA, A-K); 1N5817 – lower rating (20 V instead of 30 V) |
| 1N5819 | d1n5819 | d1n5819 | A-K | SS14 – other package (SMA, A-K); 1N5818 – lower rating (30 V instead of 40 V) |
| 1N5820 | d1n5822 | d1n5820 | A-K | 1N5821 – pin-compatible; 1N5822 – pin-compatible; SS32 – other package (SMC, A-K) |
| 1N5821 | d1n5822 | d1n5821 | A-K | 1N5822 – pin-compatible; SS34 – other package (SMC, A-K); 1N5820 – lower rating (20 V instead of 30 V) |
| 1N5822 | d1n5822 | d1n5822 | A-K | SS34 – other package (SMC, A-K); 1N5821 – lower rating (30 V instead of 40 V) |
| SS12 | ss14 | ss12 | A-K | SS14 – pin-compatible; SS16 – pin-compatible; 1N5817 – other package (DO-41, A-K) |
| SS14 | ss14 | ss14 | A-K | SS16 – pin-compatible; 1N5819 – other package (DO-41, A-K); SS12 – lower rating (20 V instead of 40 V) |
| SS16 | ss14 | ss16 | A-K | SS14 – lower rating (40 V instead of 60 V) |
| SS32 | ss34 | ss32 | A-K | SS34 – pin-compatible; SS36 – pin-compatible; 1N5820 – other package (DO-201, A-K) |
| SS34 | ss34 | ss34 | A-K | SS36 – pin-compatible; 1N5822 – other package (DO-201, A-K); SS32 – lower rating (20 V instead of 40 V) |
| SS36 | ss34 | ss36 | A-K | SS34 – lower rating (40 V instead of 60 V) |
| MBR20100CT | mbr20100ct | – | A1-K-A2 | – |

## Sources
1. Pinout item `d1n4148` (1N4148 (DO-35)), record `documentation/ecalc-sources/pinouts/discretes/d1n4148.md`, maker documents: Vishay 1N4148 datasheet 81857 Rev. 1.6 (07-Nov-2024), page 1 (parts table, ratings) and page 3 (package dimensions, cathode identification); Vishay 1N914 datasheet 85622 Rev. 2.2 (07-Nov-2024)
2. Pinout item `d1n4148w` (1N4148W (SOD-123)), record `documentation/ecalc-sources/pinouts/discretes/d1n4148w.md`, maker documents: Diodes Incorporated BAV16W/1N4148W datasheet DS30086 Rev. 32-2 (October 2026), page 1 (mechanical data: polarity cathode band) and page 4 (SOD123 outline)
3. Pinout item `bav99` (BAV99 (SOT-23)), record `documentation/ecalc-sources/pinouts/discretes/bav99.md`, maker documents: Diodes Incorporated BAV99 datasheet DS12007 Rev. 30-2 (November 2026), page 1 (internal schematic, top view) and page 2 (ratings, electrical characteristics); Diotec BAV99, BAV99L, BAV199 data sheet, version 2026-11-20, page 1 (pin numbers)
4. Pinout item `bat54` (BAT54 (SOT-23)), record `documentation/ecalc-sources/pinouts/discretes/bat54.md`, maker documents: Diodes Incorporated BAT54/A/C/S datasheet DS11005 Rev. 35-2 (October 2026), page 1 (circuit diagrams, top view); Diotec BAT54, BAT54A, BAT54C, BAT54S data sheet, version 2026-05-22, page 1 (pin numbers, marking codes)
5. Pinout item `d1n4007` (1N4007 (DO-41)), record `documentation/ecalc-sources/pinouts/discretes/d1n4007.md`, maker documents: Vishay 1N4001 to 1N4007 datasheet 88503 (Revision 29-Apr-2020), page 1 (mechanical data: color band denotes cathode end; maximum ratings), page 2 (electrical characteristics); Diodes Incorporated DS28002 Rev. 11-3 (July 2024) for the polarity cross-check; Diotec 1N4001 ... 1N4007 data sheet (version 2026-03-19) for trr
6. Pinout item `d1n5408` (1N5408 (DO-201)), record `documentation/ecalc-sources/pinouts/discretes/d1n5408.md`, maker documents: Vishay 1N5400 to 1N5408 datasheet 88516 (Revision 19-Dec-2025), page 1 (mechanical data: color band denotes cathode end; maximum ratings), page 2 (electrical characteristics); Diotec 1N5400 ... 1N5408 data sheet (version 2026-03-19) for trr
7. Pinout item `m7` (M7 (SMA)), record `documentation/ecalc-sources/pinouts/discretes/m7.md`, maker documents: Diotec M1 ... M7 Standard Recovery SMD Rectifier Diodes data sheet (version 2026-04-10), page 1 (type, ratings, SMA outline) and page 2 (characteristics); Vishay S1A to S1M datasheet 88711 (Revision 07-May-2024) for the polarity of the SMA case
8. Pinout item `uf4007` (UF4007 (DO-41)), record `documentation/ecalc-sources/pinouts/discretes/uf4007.md`, maker documents: Vishay UF4001 to UF4007 datasheet 88755 (Revision 06-Apr-2020), page 1 (mechanical data: color band denotes cathode end; maximum ratings), page 2 (electrical characteristics, checked as an image)
9. Pinout item `d1n5819` (1N5819 (DO-41)), record `documentation/ecalc-sources/pinouts/discretes/d1n5819.md`, maker documents: Vishay 1N5817, 1N5818, 1N5819 datasheet 88525 (Revision 01-Jul-2020), page 1 (mechanical data: color band denotes cathode end; maximum ratings, electrical characteristics); Diodes Incorporated DS23001 Rev. 10-2 (April 2023) for the polarity cross-check
10. Pinout item `d1n5822` (1N5822 (DO-201)), record `documentation/ecalc-sources/pinouts/discretes/d1n5822.md`, maker documents: Vishay 1N5820, 1N5821, 1N5822 datasheet 88526 (Revision 05-Apr-2019), page 1 (mechanical data: color band denotes the cathode end; maximum ratings, electrical characteristics)
11. Pinout item `ss14` (SS14 (SMA)), record `documentation/ecalc-sources/pinouts/discretes/ss14.md`, maker documents: Vishay SS12, SS13, SS14, SS15, SS16 datasheet 88746 (Revision 23-Apr-2020), page 1 (mechanical data: SMA (DO-214AC), color band denotes the cathode end; marking codes, maximum ratings), page 2 (electrical characteristics, checked as an image)
12. Pinout item `ss34` (SS34 (SMC)), record `documentation/ecalc-sources/pinouts/discretes/ss34.md`, maker documents: Vishay SS32, SS33, SS34, SS35, SS36 datasheet 88751 (Revision 23-Apr-2020), page 1 (mechanical data: SMC (DO-214AB), color band denotes the cathode end; marking codes, maximum ratings), page 2 (electrical characteristics, checked as an image)
13. Pinout item `mbr20100ct` (MBR20100CT (TO-220)), record `documentation/ecalc-sources/pinouts/discretes/mbr20100ct.md`, maker documents: onsemi MBR2080CT, MBR2090CT, MBR20100CT datasheet MBR20100CT/D Rev. 1 (January 2015), page 1 (case 221A style 6 pin legend: 1 anode, 2 and 4 cathode, 3 anode) and page 2 (maximum ratings, electrical characteristics per diode leg); Diotec MBR20100CT data sheet (version 2026-04-08)

## Choices and omissions
1N5401 to 1N5403, 1N5405, 1N5407, M2, M3, M5, M6, UF4002, UF4003, UF4005, UF4006, SS13, SS15, SS33 and SS35 (variants of items that are in the table) are left out to keep the table under 40 rows. Zener and TVS diodes, bridges, LEDs and the thyristors are not in the table: they are not replaced by pin and rating comparison alone.
