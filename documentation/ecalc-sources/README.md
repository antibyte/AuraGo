# ECalc sources

The research behind the ECalc reference tables, component codes and pinouts: what each item contains, where the values come
from and how they were cross-checked. The catalog itself (`internal/ecalc/catalog/`) only carries a short `source` citation per
item; the URLs, the comparison between sources and the reasons for each choice are here.

These files are a record for maintainers. The app does not read them, and they are not a substitute for the standards.

## Layout

| Folder | Catalog file | Content |
| --- | --- | --- |
| `conductors/` | `catalog/tables/conductors.yaml`, `catalog/calculators/finders.yaml` | Cable ampacity, correction factors, flexible cords, NEC, IEC 60228, IPC-2221 spacing, copper weight; the specs of the two finders |
| `components/` | `catalog/tables/components.yaml`, `catalog/tables/xref.yaml` | SMD sizes, MLCC dielectrics, fuses, batteries, DC barrel connectors; the cross-reference tables `xref_*.md` (replacement types of the discrete parts, of the voltage regulators and of the op-amps; own comparison of datasheet values, see [Cross-reference tables](#cross-reference-tables)) |
| `materials/` | `catalog/tables/materials.yaml` | Resistivity, dielectric constants, thermocouples, solder alloys |
| `general/` | `catalog/tables/general.yaml` | SI, constants, Greek alphabet, IP codes, mains by country, frequency bands, logic levels, ASCII, wire colours |
| `codes/` | `catalog/codes/*.yaml` | Resistor and inductor colour bands, SMD resistor, capacitor and ceramic temperature codes, with decode rules and worked examples |
| `pinouts/` | `catalog/pinouts/*.yaml` | One record per item, in a folder per group: `data/`, `audio/`, `pc_power/`, `boards/`, `modules/`, `displays/`, `debug/`, `ics/`, `discretes/`, `vehicle_mains/`. Each record says which view the drawing is written for and on what that rests, with sources, cross-check, choices and key data |
| `pinouts/displays/` | `catalog/pinouts/displays.yaml`, `displays_more.yaml` | Display modules and panels (character, graphic, OLED, TFT, e-paper, LED matrix, segment and TM1638 displays); the group `displays`. The first fifteen records moved here from `modules/` |
| `pinouts/discretes/` | `catalog/pinouts/discretes_*.yaml`, `discretes_examples.yaml` | Transistors, MOSFETs, thyristors, diodes, rectifier bridges, LEDs and the TO-92, SOT-23 and SOT-223 example lists; the group `discretes`. The six examples (TO-92, SOT-23, SOT-223, IRF540N, TIP120, BT136) moved here from `ics/` |

Each folder has a `SUMMARY.md` with the open problems of the group. Each table file has its columns, rows, sources,
cross-check and notes.

## Reading a file

- **Kind** says how far a value can be trusted: `definitional`, `transcribed standard`, `formula-derived` or
  `typical values`.
- **UNVERIFIED** marks a value that could not be confirmed. Transcribed standard values need two independent sources.
  Definitional data and binding legal text need one authoritative source. A search excerpt does not count as read.
- Sources were accessed on 2026-11-02 (pinouts: 2026-11-04) and have not been rechecked since. The pinout items added later carry their own
  access date in each record (2026-11-29 for the ICs and boards added in the second round; the discrete, display and key-data records carry
  theirs in each source line). Most standards themselves are paywalled, so the values usually come from maker documents and published
  reproductions, as each file says.

## Key data (Kenndaten) of the pinouts

Pinout records of parts with key data (transistors, regulators, ICs, displays and modules) carry a `## Specs` section: one
table per variant, with the columns **Param**, **Value**, **Condition** and **Source (page / table)**. The generic package items
(`to92`, `sot23`, `sot223`) have no key data; their records have no Specs section. Param is the id of the
dictionary `catalog/specparams.yaml`; the catalog shows the rows as key data on the pinout page.

- **Source only.** A value comes only from the maker datasheet named in the record's Sources (document, revision, date). Each row names
  the page and the table or figure where the value is printed. Nothing is taken from a distributor page, a forum or a board vendor
  unless the record says so and the value is marked UNVERIFIED.
- **Limits and characteristics.** Absolute maximum ratings are stress limits, not operating values. Characteristics are written with
  their printed minimum, typical and maximum, and each one with the test conditions printed next to it (for example
  `IC = 2 mA, VCE = 5 V`).
- **Derived values say so.** A value that we computed, not one the maker prints, is written with `derived:` at the start of its
  condition and names its basis, for example a dropout derived from the minimum input-output difference of the datasheet. A pairing
  chosen by us, such as a complement by voltage class, is named as ours in the Source column.
- **Several conditions.** A parameter may appear more than once with other conditions (for example RDS(on) at 10 V and at 4.5 V gate
  voltage); each row has its own condition.
- **Magnitudes.** PNP and P-channel ratings are written as printed, as magnitudes; the type column says which polarity they belong to.
- **UNVERIFIED** rule unchanged: a value that could not be confirmed is marked UNVERIFIED in the record and stays out of the YAML.

A changed spec updates its row in the record's Specs table, the `specs` of the item or variant in the YAML, and the spec checks in
`internal/ecalc/testdata/vectors/pinouts/<id>.json` together.

## Cross-reference tables

The `xref_*` records in `components/` describe the cross-reference tables of `catalog/tables/xref.yaml`: tables of the discrete
parts, of the voltage regulators and of the op-amps that list, row by row, every catalog part of a class (one row per
part and variant) with its case, pin order, voltage, current, power and class values. Each table has one record, and its tags name the pinout pages it covers.

- **Substitutes come only from the catalog.** The substitutes column names parts of this catalog, never an outside part.
- **Fixed wording.** *pinkompatibel* (pin-compatible): same case, same pin order, ratings at least as high. *andere Pinfolge* (pins
  differ): same case with another pin order; both orders are named. *anderes Gehäuse* (other package). *geringerer Grenzwert* (lower
  rating): same case and pin order, at least one rating lower.
- **Own comparison.** The tables are the authors' comparison of datasheet values, not a maker statement. Gain groups, switching speed,
  capacitance, safe operating area and thermal behaviour can differ even where the ratings match, and ratings of different parts are
  stated under different conditions.
- **Checked by a test.** The voltage, current and power columns must agree with the key data of the pinout pages (the test
  `TestXrefTablesMatchPinoutSpecs`); a row that does not is a bug in the table or in the spec.

## How the catalog uses this data

- Unverified cells are empty in the catalog, and the table's notes say so. A column without any value is hidden on the page.
- The Python helper scripts and the downloaded PDFs named as evidence are not in the repository: the PDFs are the makers'
  and publishers' copyrighted documents, and each source is cited so it can be fetched again.

The catalog deliberately differs from these files in a few places:

- **Aluminium ampacity:** only cells with two independent sources have values. The other columns exist but stay empty.
- **DIN versus IEC:** the ampacity tables carry the IEC values. A note names the DIN VDE 0298-4:2013 deviation.
- **Constants:** only CODATA 2022 ships, not the 2018 set the research also lists.
- **IP codes:** the `test_hint` column has one source and is left out.
- **EU SRD limits:** they ship, because Implementing Decision (EU) 2022/180 is the binding text itself.
- **CuSn6 α and the alumina upper ends:** left empty, because they were seen only as search excerpts.
- **Codes:** EIA-96 letters S and H are refused as ambiguous, `10R` reads as RKM 10 Ω, and single-source letters are refused
  as not cross-checked.
- **IPC-2221 Table 6-1:** the per-volt row has a text key and an empty `v_min`, so a numeric lookup cannot return it as a
  spacing.

## Changing a value

Change the catalog and this record together: update the table file (source, cross-check, date), the YAML and the vector file
in `internal/ecalc/testdata/vectors/tables/`, `testdata/vectors/pinouts/` or `testdata/vectors/codes.json`, whose `ref` names the source.
