# tp4056_module — TP4056 Li-ion charger module with protection / TP4056-Lademodul mit Schutzschaltung

Kind: cross-checked reproductions for the board layout (three independent publishers; the board has no maker document), chip makers' datasheets for the signals and limits (NanJing Top Power for the TP4056, Fortune Semiconductor for the DW01A)
Pins: 6; types: power 4, ground 2

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| IN+ | IN+ | Charger input, positive: 5 V, in parallel with the USB socket | Ladeeingang, Plus: 5 V, parallel zur USB-Buchse | power |
| IN- | IN- | Charger input, negative (ground of the board, same node as OUT-) | Ladeeingang, Minus (Masse der Platine, derselbe Knoten wie OUT-) | ground |
| OUT+ | OUT+ | Output to the load, positive (tied to B+) | Ausgang zur Last, Plus (mit B+ verbunden) | power |
| B+ | B+ | Battery, positive terminal of the Li-ion cell (charged to 4.2 V) | Akku, Pluspol der Li-Ionen-Zelle (wird auf 4,2 V geladen) | power |
| B- | B- | Battery, negative terminal of the cell; not the ground of the board | Akku, Minuspol der Zelle; nicht die Masse der Platine | power |
| OUT- | OUT- | Output to the load, negative (ground, switched off by the protection) | Ausgang zur Last, Minus (Masse, wird vom Schutz abgeschaltet) | ground |

The board prints names and no numbers; the pin "numbers" are the printed names.

## View
Written for the board seen from above (component side), USB socket at the left: `board` with `connector: left`. Left edge: IN+ in the upper corner, IN- in the lower corner (three gaps between them, the USB socket sits there). Right edge from top to bottom: OUT+, B+, a gap (the notch in the board edge), B-, OUT-. The plus pads are all on the upper long side, the minus pads on the lower one.

Basis:
- components101, pinout figure (a drawing of the Mini-USB board from above): socket at the left, "IN+" upper left, "IN-" lower left, right edge "OUT+", "B+", "B-", "OUT-" from top to bottom.
- best-microcontroller-projects.com, photo of the Micro-USB board "03962A" (unmirrored: "R2", "R1", "03962A" and the chip marking read normally): socket at the left, "+" upper left, "-" lower left, right edge "OUT+", "B+", "B-", "OUT-" from top to bottom.
- mischianti.org, photo "modules with and without protection" (USB-C board, unmirrored, socket at the top): "-" upper left, "+" upper right, bottom edge from the left "OUT-", "B-", "B+", "OUT+". Turned so that the socket is at the left this is the same arrangement.

## Sources
1. NanJing Top Power ASIC Corp., "TP4056 1A Standalone Linear Li-lon Battery Charger with Thermal Regulation in SOP-8", 3 pages (PDF metadata 2008, file name "tp4056_42_English"), copy hosted for SparkFun: https://dlnmh9ip6v2uc.cloudfront.net/datasheets/Prototyping/TP4056.pdf — page 1 (absolute maximum ratings: VCC -0.3 V to 8 V; "Preset 4.2V Charge Voltage with 1.5% Accuracy"; "C/10 Charge Termination"), page 2 (pin description: TEMP 1, PROG 2, GND 3, Vcc 4, BAT 5, STDBY 6, CHRG 7, CE 8; electrical characteristics: input supply voltage 4.0 / 5 / 8.0 V, float voltage 4.137 / 4.2 / 4.263 V, BAT current 1000 mA at RPROG 1.2k), page 3 (LED states: red charging, green charge termination; table RPROG to IBAT: 10k 130 mA, 5k 250, 4k 300, 3k 400, 2k 580, 1.66k 690, 1.5k 780, 1.33k 900, 1.2k 1000). Text layer extracted and read. Accessed 2026-11-29.
2. Fortune Semiconductor Corporation, "DW01x One Cell Lithium-ion/Polymer Battery Protection IC", REV. 1.7, DW01x-DS-17_EN, May 2014, copy at LCSC: https://atta.szlcsc.com/upload/public/pdf/source/20160616/1466072038371.pdf — page 4 product list (DW01A-G: overcharge detection 4.300 ± 0.050 V, release 4.100 ± 0.050 V, overdischarge detection 2.40 ± 0.100 V, release 3.0 ± 0.100 V, overcurrent detection voltage 150 ± 30 mV), page 9 electrical characteristics of the DW01A-G. Text layer extracted and read. Accessed 2026-11-29.
3. components101, "TP4056A Li-ion Battery Charging/Discharging Module", 21 February 2018: https://components101.com/modules/tp4056a-li-ion-battery-chargingdischarging-module — pin table (OUT+, B+, B-, OUT-, IN+, IN-, the two LEDs), input 4.5 to 5.5 V, 1 A by default set by RPROG (R3), no reverse-polarity protection; pinout figure https://components101.com/sites/default/files/component_pin/TP4056A-Li-ion-Battery-Charging-Module-Pinout_0.png (looked at). Accessed 2026-11-29.
4. best-microcontroller-projects.com, "TP4056" (no author or date shown): https://www.best-microcontroller-projects.com/tp4056.html — text (B- and OUT- are separate connections, unlike OUT+ and B+; DW01A about 2.4 V and 4.3 V, about 3 A with the 8205A; "You need to change the current programming resistor on the breakout board to match the lithium battery you are using - the default is 1.2k which is for a 1Ah (1000mAh) battery"; "If a load is attached to the battery while charging, then the TP4056 may not detect when the charge current has fallen to C/10. So it could continue charging - this could be dangerous"); board photo https://www.best-microcontroller-projects.com/image-files/tp4056-breakout-board-enh.jpg and schematic https://www.best-microcontroller-projects.com/image-files/tp4056-breakout-boad-schematic-enh.jpg (both looked at: TP4056 pin 5 to OUT+ and B+; R3 1.2k at PROG; DW01A with R5 100 Ω and C2 at B+/B-; FS8205A between B- and the rail of IN- and OUT-). Accessed 2026-11-29.
5. Renzo Mischianti, "TP4056 LiPo battery charger: high-resolution pinout, datasheet, and specs", 30 October 2025: https://mischianti.org/tp4056-lipo-battery-charger-high-resolution-pinout-datasheet-and-specs/ — text (IN, B and OUT pads; OUT switched by DW01A and FS8205A; thresholds 4.3 / 4.1 V, 2.4 / 3.0 V, 3 A; OUT can stay off after a trip until input power is applied); photo of the boards with and without protection https://mischianti.org/wp-content/uploads/2025/09/tp4056-modules-with-an-without-protection-compare.jpg (looked at: the board without protection has the four pads "IN-", "IN+", "BAT-", "BAT+"); pinout figure https://mischianti.org/wp-content/uploads/2025/10/TP4056-battery-charger-module-with-protection-pinout-high-resolution.png (looked at, see cross-check). Accessed 2026-11-29.
6. Jayesh Jain, zbotic.in, "TP4056 With Protection vs Without", 11 March 2026: https://zbotic.in/tp4056-with-protection-vs-without-which-module-to-buy/ — the board without protection has the input and BAT+ / BAT- only; the load of the protected board goes to OUT+ / OUT-, never to B+ / B-; on charging with a load: "The protected module supports pass-through or path charging. When USB is connected, the TP4056 charges the battery, and the load draws power simultaneously. However, if the load current is greater than the charging current (1A), the battery will also discharge while charging — this is normal and safe with the protected module." Text read; second source for the four-pad version. Accessed 2026-11-29.

Read but not counted: microcontrollerslab.com (its pinout figure is the components101 drawing); a reverse-engineered schematic "03926A BOARD ASSEMBLY" posted at mikrocontroller.net (https://www.mikrocontroller.net/attachment/589673/03926A_sch.pdf, text layer only, accessed 2026-11-29: pads IN+, IN-, +OUT, BAT+, BAT- and a fifth output pad named GND, R3 "1K2 Set for 1A", R5 100R, DW01, FS8205A; the drawing itself could not be rendered, so the connections were not read). Not opened: addicore.com (HTTP 429).

## Cross-check
- Layout: sources 3, 4 and 5 (comparison photo) show three different boards (Mini-USB, Micro-USB, USB-C) with the same arrangement of the six pads.
- Source 5's own pinout figure contradicts its comparison photo: the board photo in the figure is mirrored (the silk screen text reads mirrored), so the plus pads appear on the other long side. The labels in that figure still follow the mirrored silk screen. The unmirrored photos of sources 4 and 5 and the drawing of source 3 were followed.
- Circuit: source 4 (schematic and text) and source 5 (text) agree that OUT+ is the B+ node and that B- is separated from OUT- by the protection MOSFETs. That IN- and OUT- are one node comes from the schematic of source 4 alone.
- Input range: datasheet 4.0 to 8.0 V (absolute maximum 8 V); sources 3, 5 and 6 give 4.5 to 5.5 V. Both are in the notes.
- Protection thresholds: Fortune's product list gives 4.30 V and 2.40 V (release 3.0 V) for the DW01A; sources 4 and 5 quote the same. Source 3's text was read with another, higher over-discharge figure than the chip maker's 2.4 V (microcontrollerslab, same figure otherwise, says 2.4 V); only the chip maker's figures are used. The overcurrent trip of "about 3 A" is a statement of sources 4 and 5; the datasheet gives only the detection voltage (150 mV).
- Charge current as fitted: the datasheet's table gives 1000 mA for RPROG 1.2 kΩ, source 3 says the module charges with 1 A by default, set by R3, and the schematic and text of source 4 show R3 = 1.2 kΩ. That 1.2 kΩ is the setting for a 1000 mAh cell and that another cell needs another resistor is a statement of source 4; the catalog attributes it to that page, and "a smaller cell needs a larger resistor" follows from the datasheet table (a larger RPROG gives a lower current).
- Charging with a load connected: source 4 warns that the TP4056 may then not detect the end of the charge (C/10) and could go on charging; source 6 calls charging with a load "normal and safe" on the protected board. Not resolved: the catalog states both positions and takes no side.
- LEDs: datasheet and source 3 say red while charging and green at the end of the charge; boards with a blue second LED are sold, so the note says "the other one".

## Choices
- Shape `board`, `connector: left`, seen from the component side; gaps (`null`) put IN+ and IN- into the corners beside the socket and the notch between B+ and B-.
- B- is `power`, not `ground`: it is the negative pole of the cell and is disconnected from the board ground (IN-, OUT-) when the protection trips. Marking it as ground would suggest that B- and OUT- are interchangeable, which is the usual wiring mistake. IN- and OUT- are `ground`.
- The notes contain only statements of the sources. Since the review of 2026-11-29 they give the charge current as fitted (about 1 A) with source 4's remark on the cell size, and the two sources' opposite statements on charging with a connected load. No advice on charging without supervision is given (no source read states any).
- The behaviour after a protection trip (OUT can stay off until 5 V is applied to the input for a moment) was removed from the catalog in that review: it rests on source 5 alone.
- Not covered: the board without protection (four pads; stated in the notes, not drawn), boards with a JST socket, boards with other protection ICs.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| IN+ | IN+ | power | components101 figure "IN+" upper left; best-microcontroller-projects photo "+" upper left; datasheet VCC 4.0 to 8.0 V |
| IN- | IN- | ground | components101 figure "IN-" lower left; best-microcontroller-projects photo "-" lower left, schematic ground rail |
| OUT+ | OUT+ | power | components101 figure, top of the right edge; photo "OUT+"; schematic: OUT+ on the B+ node |
| B+ | B+ | power | components101 figure "To Battery Positive (+)"; photo "B+"; datasheet BAT pin 5 |
| B- | B- | power | components101 figure "To Battery Negative (-)"; photo "B-"; schematic: behind the FS8205A |
| OUT- | OUT- | ground | components101 figure, bottom of the right edge; photo "OUT-"; schematic ground rail |

UNVERIFIED: no document of a board maker exists; which protection IC a given clone carries (the DW01A figures apply only if it is one); the behaviour after a protection trip (OUT stays off until 5 V is applied to the input for a moment) rests on one source and is not in the catalog; whether charging with a load connected is safe is disputed between sources 4 and 6; that 1.2 kΩ suits a 1000 mAh cell is a statement of source 4 alone (the catalog attributes it); IN- and OUT- as one node rests on one schematic.
