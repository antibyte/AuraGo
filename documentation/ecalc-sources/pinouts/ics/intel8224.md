# Intel 8224 / 8228

The 8224 generates two phase clocks and synchronizes reset and ready for the 8080A. Its status strobe connects to the separate 8228 system controller.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. The 16-pin clock generator requires +12 V on VDD and +5 V on VCC. Pin 6 is the TTL copy of phase 2. Pins 10 and 11 are the processor clock outputs.

## Evidence

Checked 2026-12-30. Intel MCS-80 User’s Manual, 8224 and 8228/8238 pin configurations. Vintage Intel Microchips, package reference.

- <https://ftpmirror.your.org/pub/misc/bitsavers/pdf/intel/MCS80/98-153D__MCS-80_Users_Manual_Oct77.pdf#page=107>
- <https://deramp.com/downloads/mfe_archive/050-Component%20Specifications/Intel/Microprocessors%20and%20Support/8080%20Family/98-153B_Intel_8080_Microcomputer_Systems_Users_Manual_197509.pdf#page=63>
- <https://www.cpushack.com/wp-content/uploads/2018/06/VintageIntelMicrochipsRev4.pdf#page=1113>
- <https://www.cpushack.com/wp-content/uploads/2018/06/VintageIntelMicrochipsRev4.pdf#page=1112>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | RESET | Synchronized reset output | signal |
| 2 | /RESIN | Reset input | signal |
| 3 | RDYIN | Asynchronous ready input | signal |
| 4 | READY | Synchronized ready output | signal |
| 5 | SYNC | CPU cycle start input | signal |
| 6 | Φ2-TTL | TTL-level phase 2 output | signal |
| 7 | /STSTB | CPU status strobe | signal |
| 8 | GND | Ground | ground |
| 9 | VDD12 | +12 V clock driver supply | power |
| 10 | Φ2 | CPU clock phase 2 | signal |
| 11 | Φ1 | CPU clock phase 1 | signal |
| 12 | OSC | Oscillator output | signal |
| 13 | TANK | Overtone crystal resonant network | signal |
| 14 | XTAL2 | Crystal connection 2 | signal |
| 15 | XTAL1 | Crystal connection 1 | signal |
| 16 | VCC | +5 V supply | power |

## Key data

- type — 8080 clock and system control
- interface — MCS-80 · Intel 8080A
