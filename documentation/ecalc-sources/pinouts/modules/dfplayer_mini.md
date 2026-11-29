# dfplayer_mini — DFRobot DFPlayer Mini MP3 module (16-pin) / DFRobot DFPlayer Mini MP3-Modul (16-polig)

Kind: authoritative maker documents (DFRobot's wiki for its board; the datasheet of the module's maker Flyron, as distributed in DFRobot's own repository)
Pins: 16; types: power 1, ground 2, signal 9, data 4

## Pins
| No. | Name | Function (en) | Function (de) | Type |
| --- | --- | --- | --- | --- |
| 1 | VCC | Supply 3.2 to 5.0 V, typically 4.2 V | Versorgung 3,2 bis 5,0 V, typisch 4,2 V | power |
| 2 | RX | UART input of the module, 3.3 V level, 9600 baud; 1 kΩ in series from a 5 V controller | UART-Eingang des Moduls, 3,3-V-Pegel, 9600 Baud; 1 kΩ in Reihe bei einem 5-V-Controller | data |
| 3 | TX | UART output of the module, 3.3 V level | UART-Ausgang des Moduls, 3,3-V-Pegel | data |
| 4 | DAC_R | Audio output, right channel, for headphones or an amplifier | Audioausgang, rechter Kanal, für Kopfhörer oder Verstärker | signal |
| 5 | DAC_L | Audio output, left channel, for headphones or an amplifier | Audioausgang, linker Kanal, für Kopfhörer oder Verstärker | signal |
| 6 | SPK_1 | Speaker output + of the built-in amplifier (speaker between pins 6 and 8, less than 3 W) | Lautsprecherausgang + des eingebauten Verstärkers (Lautsprecher zwischen Pin 6 und 8, unter 3 W) | signal |
| 7 | GND | Ground | Masse | ground |
| 8 | SPK_2 | Speaker output - of the built-in amplifier; not ground | Lautsprecherausgang - des eingebauten Verstärkers; nicht Masse | signal |
| 9 | IO_1 | Trigger input 1, button to GND: short press changes the track, long press lowers the volume | Trigger-Eingang 1, Taster gegen GND: kurz drücken wechselt den Titel, lang drücken senkt die Lautstärke | signal |
| 10 | GND | Ground | Masse | ground |
| 11 | IO_2 | Trigger input 2, button to GND: short press changes the track, long press raises the volume | Trigger-Eingang 2, Taster gegen GND: kurz drücken wechselt den Titel, lang drücken erhöht die Lautstärke | signal |
| 12 | ADKEY_1 | AD key input 1: a button to GND plays the first track | AD-Tasteneingang 1: Taster gegen GND spielt den ersten Titel | signal |
| 13 | ADKEY_2 | AD key input 2: a button to GND plays the fifth track | AD-Tasteneingang 2: Taster gegen GND spielt den fünften Titel | signal |
| 14 | USB+ | USB D+ (DP), for a USB flash drive or a PC | USB D+ (DP), für einen USB-Stick oder einen PC | data |
| 15 | USB- | USB D- (DM), for a USB flash drive or a PC | USB D- (DM), für einen USB-Stick oder einen PC | data |
| 16 | BUSY | Status output: low while playing, high in standby | Statusausgang: low beim Abspielen, high im Standby | signal |

## View
Written for the module seen from above, the side with the microSD (TF) socket, with the semicircular notch in the board edge at the top and the card slot opening at the bottom: `dip` with 16 pins, 1 at the top left, down the left row to 8, then up the right row from 9 (bottom right) to 16 (top right).

Basis:
- DFRobot wiki, figure "DFR0299 PIN MAP": the module from above (TF socket visible, notch at the top, "DFPlayer Mini" printed above the socket); left row from the top VCC, RX, TX, DAC_R, DAC_I [sic, DAC_L], SPK_1, GND, SPK_2; right row from the top BUSY, USB-, USB+, ADKEY_2, ADKEY_1, IO_2, GND, IO_1. No numbers in this figure.
- DFRobot wiki, wiring figure of the I/O mode: symbol "DFPLAYER MINI" with the numbers 1 VCC to 8 SPK2 down the left side and 9 IO 1 to 16 BUSY up the right side.
- Flyron FN-M16P datasheet, section 2 figure: "1 VCC ... 8 SPK-" on the left, "BUSY 16 ... I/O1 9" on the right, the same order.

## Sources
1. DFRobot, wiki "DFPlayer Mini SKU DFR0299" (no revision or date shown; copyright 2025): https://wiki.dfrobot.com/DFPlayer_Mini_SKU_DFR0299 — specification (working voltage DC 3.2 to 5 V; sampling rates; 9600 bps), FAQ (1 kΩ resistor between a 5 V controller's TX and the module's RX; logic about 3.3 V; no hot-plugging); pin map figure https://dfimg.dfrobot.com/nobody/wiki/77048a25b85b6e29438244020e7237e1_0x0.png.webp, pin table image https://dfimg.dfrobot.com/nobody/wiki/c0ee0e83de43022bd0c17fe640290ed3_0x0.png.webp (VCC "DC3.2~5.0V; Type: DC4.2V"; RX input, TX output; DAC_R, DAC_L "Drive earphone and amplifier"; SPK2 "Speaker-", SPK1 "Speaker+", "Drive speaker less than 3W"; IO1 "Short press to play previous (long press to decrease volume)"; IO2 "Short press to play next (long press to increase volume)"; ADKEY1 first segment, ADKEY2 fifth segment; USB+ DP, USB- DM; BUSY "Low means playing"), I/O mode wiring figure https://dfimg.dfrobot.com/nobody/wiki/9648cfcfb9b407547b04871a9ba32acb_0x0.png.webp (numbered symbol, speaker between pins 6 and 8, buttons S1 to S4 from IO 1, IO 2, ADKEY1 and ADKEY2 to GND). All three images looked at. Accessed 2026-11-29.
2. Flyron Technology Co., Ltd., "FN-M16P Embedded MP3 Audio Module Datasheet", V1.0 (PDF created 2017-12-21), copy in DFRobot's repository: https://github.com/DFRobot/DFRobotDFPlayerMini/blob/master/doc/FN-M16P%2BEmbedded%2BMP3%2BAudio%2BModule%2BDatasheet.pdf — section 1.2 (built-in 3 W amplifier for a 4 or 8 Ω, 3 W speaker), 1.3 (UART 3.3 V TTL level; working voltage "DC3.3~5.0V; Typical: DC4.2V"), section 2 (numbered pin figure and pin table, table VCC "DC3.2~5.0V"; Busy "Low level when working, and high level when standby"), section 5 (figure 5-2: "When using a 5V MCU, please attach a 1K resistor between the TX and RX ports"), section 6 (I/O input high level at most VDD + 0.3 V, test condition VDD = 3.3 V; output high 2.7 V min). Text layer extracted and read; the figures themselves were not rendered. Accessed 2026-11-29.
3. Nikhil Agnihotri, Engineers Garage, "Arduino, DFPlayer Mini / MP3-TF-16P MP3 playing", 11 June 2024: https://www.engineersgarage.com/arduino-dfplayer-mini-mp3-tf-16p-mp3-playing/ — only for the statement that the MP3-TF-16P clone has the same pin configuration and another chipset. Text read. Accessed 2026-11-29.

## Cross-check
- Order and numbers: DFRobot's two figures and Flyron's figure agree on all 16 positions.
- Speaker pins: the three figures put SPK1 (Flyron: SPK+) at pin 6 and SPK2 (SPK-) at pin 8. Flyron's pin table numbers them 6 SPK2 "Speaker-" and 8 SPK1 "Speaker+", and DFRobot's unnumbered table lists SPK2 before SPK1 in the same way. The figures were followed (three against the table order); the note names the conflict. Both pins are amplifier outputs, so only the phase of the speaker depends on it.
- IO_1 and IO_2: the table says IO1 previous / volume down and IO2 next / volume up; the wiring figure labels the button on IO 1 "Next/Vol-" and the one on IO 2 "Pre/Vol+". Both agree on the volume direction and disagree on previous and next; the functions state only what agrees.
- Supply: DFRobot 3.2 to 5 V; Flyron's table 3.2 to 5.0 V, its parameter list 3.3 to 5.0 V; typical 4.2 V in both.
- DFRobot's pin map prints "DAC_I" for the left DAC output; the table and both other figures say DAC_L.

## Choices
- Shape `dip` (16), because the maker numbers the module like a DIP package; names with underscore as in DFRobot's pin map figure.
- UART and USB lines `data`; the audio outputs, speaker outputs, key inputs and BUSY `signal`.
- SPK_2 is `signal`, not `ground`: it is the second output of a bridge amplifier.
- Not covered: the serial command set, the ADKEY resistor values, clone modules (MP3-TF-16P and others with other decoder chips).

## Spot-check
| No. | Name | Type | Reference |
| --- | --- | --- | --- |
| 1 | VCC | power | DFRobot pin map (top left), wiring figure pin 1; Flyron section 2 "1 VCC" |
| 2 | RX | data | DFRobot pin map, wiring figure pin 2, table "UART serial input"; Flyron "2 RX" |
| 6 | SPK_1 | signal | DFRobot pin map "SPK_1", wiring figure pin 6 SPK1; Flyron figure "6 SPK+" |
| 8 | SPK_2 | signal | DFRobot pin map "SPK_2", wiring figure pin 8 SPK2; Flyron figure "8 SPK-" |
| 9 | IO_1 | signal | DFRobot pin map (bottom right), wiring figure pin 9; Flyron "I/O1 9" |
| 10 | GND | ground | DFRobot pin map, wiring figure pin 10; Flyron "GND 10" |
| 16 | BUSY | signal | DFRobot pin map (top right), wiring figure pin 16; Flyron "BUSY 16" |

UNVERIFIED: which of IO_1 and IO_2 is "previous" and which is "next" (the maker contradicts itself); the polarity names of the speaker pins (figures against tables); clone modules.
