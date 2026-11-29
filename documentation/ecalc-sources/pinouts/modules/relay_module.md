# relay_module — Relay module, 2 channels, 5 V (optocoupler) / Relaismodul, 2 Kanäle, 5 V (Optokoppler)

Kind: cross-checked reproductions (two independent vendor figures agree on the layout, a third confirms the control header; no maker document exists)
Pins: 13; types: power 3, ground 2, signal 8

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| VCC | VCC | Supply of the input side (optocouplers), 5 V; with the jumper fitted also of the relay coils | Versorgung der Eingangsseite (Optokoppler), 5 V; mit gestecktem Jumper auch der Relaisspulen | power |
| IN2 | IN2 | Control input of relay 2, active low | Steuereingang von Relais 2, aktiv low | signal |
| IN1 | IN1 | Control input of relay 1, active low | Steuereingang von Relais 1, aktiv low | signal |
| GND | GND | Ground | Masse | ground |
| J.GND | GND | Ground of the relay supply | Masse der Relaisversorgung | ground |
| J.VCC | VCC | VCC at the jumper header, the same net as VCC of the control header in Handson Technology's schematic; the jumper joins it to JD-VCC. With the jumper removed, Last Minute Engineers says to leave this pin unconnected | VCC an der Jumper-Leiste, im Schaltplan von Handson Technology dasselbe Netz wie VCC der Steuerleiste; der Jumper verbindet es mit JD-VCC. Bei gezogenem Jumper soll dieser Pin laut Last Minute Engineers unbeschaltet bleiben | power |
| JD-VCC | JD-VCC | Supply of the relay coils, 5 V: through the jumper from VCC, or from a separate supply with the jumper removed | Versorgung der Relaisspulen, 5 V: über den Jumper aus VCC oder bei gezogenem Jumper aus einer eigenen Versorgung | power |
| T1 | NC | Relay at the jumper end: normally closed contact | Relais am Jumper-Ende: Öffner (Ruhekontakt) | signal |
| T2 | COM | Relay at the jumper end: common contact | Relais am Jumper-Ende: gemeinsamer Kontakt | signal |
| T3 | NO | Relay at the jumper end: normally open contact | Relais am Jumper-Ende: Schließer (Arbeitskontakt) | signal |
| T4 | NC | Relay at the control-header end: normally closed contact | Relais am Ende der Steuerleiste: Öffner (Ruhekontakt) | signal |
| T5 | COM | Relay at the control-header end: common contact | Relais am Ende der Steuerleiste: gemeinsamer Kontakt | signal |
| T6 | NO | Relay at the control-header end: normally open contact | Relais am Ende der Steuerleiste: Schließer (Arbeitskontakt) | signal |

The board prints names, no numbers. Header pins are named by the silk screen ("J." marks the two pins of the 3-pin jumper header whose names repeat); the six screw terminals are T1 to T6, counted from the end of the board where the jumper header sits.

## View
Written for the board seen from above (relays facing the viewer) with the 6-way screw terminal at the left edge and the two pin headers at the right edge. `board` shape:

- `right`, top to bottom: control header VCC, IN2, IN1, GND, one empty position, jumper header GND, VCC, JD-VCC;
- `left`, top to bottom: NO, COM, NC of the upper relay (T6, T5, T4), then NO, COM, NC of the lower relay (T3, T2, T1).

Basis:
- Last Minute Engineers, "Relay Module Pinout" figure: drawing in this orientation; right edge from the top 1 VCC, 2 IN2, 3 IN1, 4 GND, then 5 GND, 6 VCC, 7 JD-VCC with the jumper on 6 and 7; left edge from the top 13 NO, 12 COM, 11 NC, 10 NO, 9 COM, 8 NC.
- components101 pinout photo (perspective, relays marked SONGLE SRD-05VDC-SL-C, 10A 250VAC, 10A 30VDC): along the header edge JD-VCC, VCC, GND, then GND, IN1, IN2, VCC; along the terminal edge, starting at the same end of the board, relay 1 normally closed, common, normally open, then relay 2 normally closed, common, normally open.

Both give the same sequence on both edges and the same relation between the edges (the NC terminal of one relay lies at the jumper end, the NO terminal of the other at the control-header end).

## Sources
1. Last Minute Engineers, "Interface Two-Channel Relay Module with Arduino": https://lastminuteengineers.com/two-channel-relay-module-arduino-tutorial/ with the figure https://lastminuteengineers.com/wp-content/uploads/arduino/relay-module-pinout.png — figure read as an image; page text via the fetch tool: inputs active low, JD-VCC supplies the coils, jumper between VCC and JD-VCC, with the jumper removed a separate 5 V supply at JD-VCC and GND and the VCC pin of that header left free, 10 A at 250 V AC or 30 V DC, about 70 mA per relay. Accessed 2026-11-29.
2. components101, "5V Dual-Channel Relay Module": https://components101.com/switches/5v-dual-channel-relay-module-pinout-features-applications-working-datasheet with the figure https://components101.com/sites/default/files/component_pin/Dual-Channel-Relay-Module-Pinout.jpg — figure read as an image; page text via the fetch tool: pin table JD-VCC, VCC, GND, GND, IN1, IN2, VCC, relay coil activated only when the input is low, about 70 mA per channel, contacts 250 V AC or 30 V DC, 10 A. Accessed 2026-11-29.
3. Handson Technology, "User Guide 2 Channel 5V Optical Isolated Relay Module": https://handsontec.com/dataspecs/2Ch-relay.pdf — pages 1 to 3 rendered and read: low level trigger, 15-20 mA driver current per channel, relays AC250V 10A or DC30V 10A, "connect Vcc to Arduino +5 volts but do NOT connect Arduino Ground. Remove the Vcc to JD-Vcc jumper. Connect a separate +5 supply to JD-Vcc and board Gnd", the 3.3 V remark ("sometimes possible"), "The digital inputs from Arduino are Active LOW". Its layout drawing shows another board (header VCC, CH1, CH2, GND with S, V, G columns), so it is used for the electrical statements only. Accessed 2026-11-29.
4. Envistia Mall, "2-Channel 5V SPDT Relay Module with Optocoupler User Guide": https://envistiamall.com/blogs/learn/2-channel-5v-spdt-relay-module-with-optocoupler-user-guide — via the fetch tool: control header in the order GND, IN1, IN2, VCC, inputs active low and off when high or floating, 15-20 mA per channel, jumper on or off. Accessed 2026-11-29.
5. Random Nerd Tutorials, "Guide for Relay Module with Arduino": https://randomnerdtutorials.com/guide-for-relay-module-with-arduino/ with the figure https://randomnerdtutorials.com/wp-content/uploads/2016/12/relay-module-pinout.jpg — figure read as an image (photo of a real board from above, "2 Relay Module", terminals at the left, headers at the right: VCC, IN2, IN1, GND, then GND, VCC, JD-VCC from the top; silk "K2" at the upper and "K1" at the lower terminal block, LEDs "IN2" at the top and "IN1" at the bottom; the lower block labelled NO, COM, NC from the top); page text: "input 1 (IN1) and input 2 (IN2) to control the bottom and top relays, respectively". Added by the review of 2026-11-29. Accessed 2026-11-29.

## Cross-check
- Control header GND, IN1, IN2, VCC and jumper header GND, VCC, JD-VCC: sources 1 and 2 agree, source 4 confirms the control header.
- Terminals: sources 1 and 2 agree on NC, COM, NO per relay and on which end is which.
- Which relay belongs to IN1: source 2 labels the relays (relay 1 at the jumper end), and the photo of source 5 shows the silk K1 and the LED IN1 at the jumper end, with the text that IN1 controls the bottom relay. Two sources; the terminal functions still name the relays by position, and the notes give the assignment.
- Layout: the photo of source 5 is a third picture with the same header order and, for the lower relay, the same NO, COM, NC order as sources 1 and 2.
- Active low, jumper and isolation, relay rating: sources 1 to 4 agree where they speak.
- Input current: sources 3 and 4 give "15-20mA" of driver current per channel. The schematic of source 3 has 1 kΩ (R1, R4) in series with the optocoupler LED and the indicator LED between VCC and the input, which gives a few milliamperes at 5 V, not 15 to 20 mA; the same guide suggests changing R1 "from 1000 ohms to something like 220 ohms" for 3.3 V signals. The figure contradicts the vendor's own schematic and was removed from the catalog by the review of 2026-11-29.
- Jumper header VCC: in the schematic of source 3 the VCC pin of the 3-pin header carries the same net name as VCC of the control header. Source 1 says "If you remove the jumper, leave this VCC pin disconnected. It's only used for the shared power configuration." Each statement has one source; the catalog gives both with their source's name.
- One-channel boards: Last Minute Engineers (https://lastminuteengineers.com/one-channel-relay-module-arduino-tutorial/) and components101 (https://components101.com/switches/5v-single-channel-relay-module-pinout-features-applications-working-datasheet) agree on the header IN, GND, VCC but put NO and NC on opposite sides relative to it and disagree on active low against active high; Handson's 1-channel guide shows a third board with screw terminals DC+, DC-, IN. No 1-channel item was written.

## Choices
- `board` shape in the view of source 1.
- The relay contacts are `signal`: they are neither a supply of the module nor ground; the type list has no better fit, and the outputs of the driver items are `signal` too. The mains warning is in the notes.
- The warning follows the wording of the vehicle and mains items.
- The creepage remark in the notes is a caution, not a measured fact: no source gives the distances.
- Not covered: 1-, 4- and 8-channel boards, boards with a high/low trigger jumper, solid-state relay boards.

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| VCC | VCC | power | LME figure pin 1; components101 figure, last pin of the control header; Envistia order GND, IN1, IN2, VCC |
| IN1 | IN1 | signal | LME figure pin 3; components101 figure "IN 1" |
| GND | GND | ground | LME figure pin 4; components101 figure |
| JD-VCC | JD-VCC | power | LME figure pin 7; components101 figure "JD VCC"; Handson guide page 2 |
| T1 | NC | signal | LME figure terminal 8; components101 "Relay 1 Normally Closed" |
| T2 | COM | signal | LME figure terminal 9; components101 "Relay 1 Common" |
| T6 | NO | signal | LME figure terminal 13; components101, normally open contact of relay 2 |

UNVERIFIED: no document of the board's maker exists. The current an input takes (the vendors' 15 to 20 mA contradicts the schematic of source 3; not in the catalog). That the VCC pin of the jumper header must stay unconnected with the jumper removed is the advice of source 1 alone, and that it is the same net as VCC of the control header is read from the schematic of source 3 alone. The clearance and creepage distances of the board, and whether a given clone has the optocouplers fitted, were not verified.
