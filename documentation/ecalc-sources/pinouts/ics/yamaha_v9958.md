# Yamaha V9958 MSX-VIDEO

This successor to the V9938 adds horizontal scrolling and YJK colour modes. CD0–CD7 face the CPU and RD0–RD7 connect to video RAM. R, G and B are analog outputs.

Top view, notch at the top. Pin 1 is at the upper left, with numbering counterclockwise. Pin 33 is the substrate bias output VBB. The DAC has separate supply and ground contacts. Yamaha specifies a 1.78 mm lead pitch for the shrink package.

## Evidence

Checked 2026-12-30. Yamaha V9958 Technical Data Book, sections 4 and 9. MSX Wiki, packaging.

- <https://map.grauw.nl/resources/video/yamaha_v9958.pdf#page=6>
- <https://map.grauw.nl/resources/video/yamaha_v9958.pdf#page=7>
- <https://map.grauw.nl/resources/video/yamaha_v9958.pdf#page=33>
- <https://www.msx.org/wiki/Yamaha_V9958>

## Contacts

| No. | Signal | Function | Type |
| --- | --- | --- | --- |
| 1 | GND | Ground | ground |
| 2 | /DHCLK | High resolution dot clock | signal |
| 3 | /DLCLK | Low resolution dot clock | signal |
| 4 | /VRESET | Vertical sync input | signal |
| 5 | /HSYNC | Horizontal sync output | signal |
| 6 | /CSYNC | Composite sync output | signal |
| 7 | BLEO | Field and blanking indication | signal |
| 8 | CPUCLK/VDS | CPU clock or VRAM data select | signal |
| 9 | /RESET | Reset, active low | signal |
| 10 | /YS | Key signal for video overlay | signal |
| 11 | CBDR | Colour bus direction | signal |
| 12 | C7 | Colour bus bit 7 | data |
| 13 | C6 | Colour bus bit 6 | data |
| 14 | C5 | Colour bus bit 5 | data |
| 15 | C4 | Colour bus bit 4 | data |
| 16 | C3 | Colour bus bit 3 | data |
| 17 | C2 | Colour bus bit 2 | data |
| 18 | C1 | Colour bus bit 1 | data |
| 19 | C0 | Colour bus bit 0 | data |
| 20 | GND-DAC | Video DAC ground | ground |
| 21 | VDD-DAC | Video DAC supply | power |
| 22 | G | Green analog output | signal |
| 23 | R | Red analog output | signal |
| 24 | B | Blue analog output | signal |
| 25 | /INT | Interrupt request, active low | signal |
| 26 | /WAIT | Extend the bus cycle | signal |
| 27 | /HRESET | Horizontal sync input | signal |
| 28 | MODE1 | Host interface mode bit 1 | signal |
| 29 | MODE0 | Host interface mode bit 0 | signal |
| 30 | /CSW | CPU write strobe | signal |
| 31 | /CSR | CPU read strobe | signal |
| 32 | CD7 | CPU data bit 7 | data |
| 33 | VBB | Substrate bias output | signal |
| 34 | CD6 | CPU data bit 6 | data |
| 35 | CD5 | CPU data bit 5 | data |
| 36 | CD4 | CPU data bit 4 | data |
| 37 | CD3 | CPU data bit 3 | data |
| 38 | CD2 | CPU data bit 2 | data |
| 39 | CD1 | CPU data bit 1 | data |
| 40 | CD0 | CPU data bit 0 | data |
| 41 | RD0 | Video RAM data bit 0 | data |
| 42 | RD1 | Video RAM data bit 1 | data |
| 43 | RD2 | Video RAM data bit 2 | data |
| 44 | RD3 | Video RAM data bit 3 | data |
| 45 | RD4 | Video RAM data bit 4 | data |
| 46 | RD5 | Video RAM data bit 5 | data |
| 47 | RD6 | Video RAM data bit 6 | data |
| 48 | RD7 | Video RAM data bit 7 | data |
| 49 | AD0 | Video RAM address bit 0 | data |
| 50 | AD1 | Video RAM address bit 1 | data |
| 51 | AD2 | Video RAM address bit 2 | data |
| 52 | AD3 | Video RAM address bit 3 | data |
| 53 | AD4 | Video RAM address bit 4 | data |
| 54 | AD5 | Video RAM address bit 5 | data |
| 55 | AD6 | Video RAM address bit 6 | data |
| 56 | AD7 | Video RAM address bit 7 | data |
| 57 | R/W | VRAM write control | signal |
| 58 | VDD | Positive supply | power |
| 59 | /CASX | Expansion video memory column strobe | signal |
| 60 | /CAS1 | Video memory column strobe for bank 1 | signal |
| 61 | /CAS0 | Video memory column strobe for bank 0 | signal |
| 62 | /RAS | DRAM row address strobe | signal |
| 63 | XTAL1 | Crystal or external clock | signal |
| 64 | XTAL2 | Crystal connection | signal |

## Key data

- type — Video display processor
- interface — MSX2+ · MSX turbo R
