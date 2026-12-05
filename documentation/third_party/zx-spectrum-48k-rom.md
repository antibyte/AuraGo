# ZX Spectrum 48K ROM Attribution

The WasBas gallery demo "ZX Spectrum 48K" boots the original Sinclair ZX Spectrum 16K/48K ROM.

- What it is: the 16,384-byte system ROM of the Sinclair ZX Spectrum 16K/48K, including the BASIC interpreter
- Copyright: 1982 Amstrad plc and its owners
- Terms: used with Amstrad's kind permission for emulator use; it may not be sold. The source repository's `info.txt` states: "These ROMs are copyright of Amstrad and their owners, and are used with kind permission."
- Source: https://github.com/spectrumforeveryone/zx-roms, file `spectrum16-48/spec48.rom`
- SHA-1: `5ea7c2b824672e914525d1d5c419d71b84a426a2`
- CRC32: `ddee531f`

The ROM is embedded as hex text in `internal/wasbas/examples/zxspectrum/rom48.bas`. The rest of the demo (Z80 CPU, ULA video, keyboard, beeper) is original AuraGo code and does not contain any other Sinclair or Amstrad material.
