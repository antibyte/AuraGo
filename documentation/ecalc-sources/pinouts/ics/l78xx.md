# l78xx — L78xx fixed regulators (TO-220) / L78xx Festspannungsregler (TO-220)

Kind: authoritative maker document
Pins: 3; types: power 2, ground 1

## View
Shape `to`, package `to220`: label side towards the viewer, leads pointing down, pins left to right `1`, `2`, `3`. Basis: ST's Figure 2 is captioned "Pin connections (top view)". For TO-220 it draws the package on its side, tab with hole on the left and leads to the right, with OUTPUT at the top, GROUND in the middle, INPUT at the bottom. Turning that drawing 90° clockwise, so that the leads point down, moves the top lead to the right: left to right INPUT, GROUND, OUTPUT. I rendered both revisions' pages to images and looked at them.

## Sources
1. STMicroelectronics, L78 Positive voltage regulator ICs, DS0422 Rev 38 (February 2025; named DocID2143 up to Rev 34), section 2, Figure 2 (PDF page 3). Read at https://www.st.com/resource/en/datasheet/l78.pdf, accessed 2026-12 (the earlier read of Rev 34 from https://protostack.com.au/download/l7805.pdf, accessed 2026-11-04, gave the same figure). Covers TO-220.
2. STMicroelectronics, L78xx, L78xxC Positive voltage regulators, Rev 19 (March 2008), section 2, Figure 2. Read from a copy at https://static.rapidonline.com/pdf/47-3550.pdf, page 6, accessed 2026-11-04. Covers TO-220.

Not reachable: ST's own https://www.st.com/resource/en/datasheet/l78.pdf timed out or reset from here in every attempt (curl over HTTP/2 and HTTP/1.1, WebFetch), so the newest revision was not read. A search result names Rev 38 of February 2025; that excerpt does not count as read. Both copies above are ST's own PDFs, hosted by others.

## Cross-check
Both revisions give the same lead order for TO-220. It confirms the order in the task (in, ground, out).

One difference, the tab: Rev 34 and Rev 38 print `GND` next to the TO-220 tab, while Rev 19 prints no label on the TO-220 tab, only on D²PAK and DPAK. I use Rev 38, the newest one; Rev 19 does not contradict it. The tab connection therefore rests on one revision.

Neither revision numbers the TO-220 leads. Nothing UNVERIFIED about names or order.

## Choices
- Numbers `1`, `2`, `3` are positions from left to right in the front view, because ST names the leads without numbers. The notes say so.
- Names follow ST's figure: `INPUT`, `GROUND`, `OUTPUT`.
- Types: `INPUT` and `OUTPUT` are `power` by the catalog schema; `GROUND` is `ground`.
- The TO-220FP has the same lead order in both revisions, so the notes mention it. Its tab is not labelled in either figure, so the page says nothing about it.
- Left out: D²PAK, DPAK and the TO-3 of Rev 19. Other makers' 78xx parts were not checked, and the page names ST's series only.

## Specs

Key data (Kenndaten) for the item's `specs`, added 2026-12. Every value is from the datasheet(s) below; page numbers are PDF/printed pages of that revision. Limits have no typ.

Datasheet used:
- STMicroelectronics, L78 Positive voltage regulator ICs, DS0422 Rev 38 (February 2025). https://www.st.com/resource/en/datasheet/l78.pdf, accessed 2026-12.

| Param | Value | Condition | Page/table |
| --- | --- | --- | --- |
| type | Fixed positive voltage regulator (L78xx series) |  | p. 1, title and features |
| vin_max | max 35 V | VO = 5 to 18 V | p. 4, Table 1 Absolute maximum ratings, VI |
| vin_max | max 40 V | VO = 20 V, 24 V | p. 4, Table 1, VI |
| tj | max 125 °C | operating junction temperature | p. 4, Table 1, TOP |
| tstg | min -65 °C; max 150 °C |  | p. 4, Table 1, TSTG |
| iq | max 8 mA | L7805C, L7812C, L7815C, TJ = 25 °C | p. 13, 18, 19, Tables 10, 15, 16, Id |
| vout | min 4.8 V; typ 5 V; max 5.2 V | L7805C, TJ = 25 °C, VI = 10 V, IO = 500 mA | p. 13, Table 10 (L7805C) |
| vout | min 11.5 V; typ 12 V; max 12.5 V | L7812C, TJ = 25 °C, VI = 19 V, IO = 500 mA | p. 18, Table 15 (L7812C) |
| vout | min 14.4 V; typ 15 V; max 15.6 V | L7815C, TJ = 25 °C, VI = 23 V, IO = 500 mA | p. 19, Table 16 (L7815C) |
| iout | max 1.5 A | with adequate heat sinking | p. 1, Features (output current up to 1.5 A) |
| vdo | typ 2 V | L7805C, L7812C, L7815C, IO = 1 A, TJ = 25 °C | p. 13, 18, 19, Tables 10, 15, 16, Vd |
| rth_ja | max 50 °C/W | TO-220 | p. 4, Table 2, RthJA |
| rth_jc | max 5 °C/W | TO-220 | p. 4, Table 2 Thermal data, RthJC |
| top | min 0 °C; max 125 °C | junction, L78xxC and L78xxAC | p. 4, Table 1, TOP |
| top | min -40 °C; max 125 °C | junction, L78xxAB | p. 4, Table 1, TOP |

Notes, choices and open points:
- Item has pins only (no variants), so the specs are the series data with conditions: output voltage for L7805C, L7812C, L7815C (the most used C types; the sheet also lists 06/08/8.5/09/18/24 V and the A types).
- Used the current ST sheet DS0422 Rev 38 (February 2025); the item source and this record now cite it (earlier: DocID2143 Rev 34 and Rev 19). Values agree.
- vdo 2 V is typ in Tables 10/15/16 (C types, IO = 1 A); Iq (Id) is max 8 mA. The A types have Iq max 6 mA (L7805A, p. 6) and 2 % output tolerance.
- Absolute maximum 'Output current: internally limited', power dissipation internally limited (no number). 1.5 A is the Features claim.
- tj/top: Table 1 gives one 'operating junction temperature range'; tj max 125 C applies to all versions, the lower bound differs (0 C for C/AC, -40 C for AB).
