# Aura BASIC 64

Three MIT-licensed replacement images for a Commodore 64. The WasBas example runs the assembled code on its emulated 6510. The firmware needs no callbacks into WasBas.

| Image | Size | Mapping |
| --- | ---: | --- |
| `basic.bin` | 8192 bytes | $A000–$BFFF |
| `kernal.bin` | 8192 bytes | $E000–$FFFF |
| `chargen.bin` | 4096 bytes | Character ROM, including reverse and lowercase banks |

Use the BASIC and KERNAL images together. BASIC calls arithmetic routines in the upper ROM. The character generator uses original AuraGo lettering and graphic cells. The first 64 characters come from the earlier WasBas C64 example. No Commodore code, font image or disassembly listing is an input to the build.

## Run

In WasBas, open **Graphics & simulation → Commodore 64 Emulator**, start the project and press **F8** or click **F8 ROM**. The blue screen should show **AURA BASIC 64** and **READY.**. The separate autostart example boots directly into this screen. F2 resets the current machine. F4 leaves ROM mode and discards its RAM. F5 restarts the player.

```basic
10 DEF FN S(X)=X*X
20 FOR I=1 TO 5
30 PRINT "SQUARE ";I;FN S(I)
40 NEXT I
LIST
RUN
```

Try `POKE 53280,3` for a cyan border. The WasBas example also places an independent machine-code routine in RAM. `SYS 51200` increments the border register there. Bare ROM images require a program at that address before calling it.

## Build and verify

Use Python 3.10+ and an isolated environment. Run these commands in the source directory. The sole development dependency is py65. Its assembler encodes individual instructions and its NMOS 6502 executes the binary tests. No dependency is installed in the player.

```sh
python -m pip install -r requirements.txt
python -m unittest -v test_rom
python build.py --out out
```

The output contains the three images, SHA-256 digests, a symbol map and `aurago-c64-rom.zip` with the sources, build tool, tests, license and WasBas module. The build rejects duplicate labels, unstable addresses, branch overflows, overlaps and writes outside the two CPU ROMs. Source uses one statement per line, `.org`, `.byte`, `.word`, `.text`, hexadecimal or decimal values and named labels. A conditional `jxx` expands to the inverse short branch over an absolute jump.

For the AuraGo gallery run the following from the repository root.

```sh
python internal/wasbas/c64rom/build.py --wasbas internal/wasbas/examples/c64/openrom.bas
python internal/wasbas/c64rom/build.py --check internal/wasbas/examples/c64/openrom.bas
go generate ./internal/wasbas/examples
go test ./internal/wasbas/examples -run 'TestC64|TestEmbeddedGalleryMatchesSources'
npm run test:wasbas
```

## Interfaces and compatibility

- Reset detects an autostart cartridge signature or initializes the system, copies indirect vectors to $0314–$0333 and enters BASIC through $A000. Interrupts update the clock and scan CIA1. All 39 public KERNAL slots at $FF81–$FFF3 have entry points. Their individual behaviors have different levels of coverage.
- The screen editor supports colors, reverse video, cursor positioning, scrolling, character I/O and line input. Physical keyboard scanning uses the CIA matrix. In WasBas the PC keyboard layout feeds the ten-byte queue at $0277. No KERNAL call is intercepted in ROM mode.
- BASIC stores linked tokenized lines at $0801. It supports direct mode, editing, LIST ranges, expressions, numeric variables, strings, single-dimensional numeric arrays, FOR/NEXT, IF, GOTO, GOSUB, ON, DEF FN, DATA/READ, PEEK, POKE and SYS. The evaluator stores ordinary numeric variables in the C64 five-byte format. Intermediate arithmetic uses a signed 64-bit fixed-point value with 40 fractional bits. The numeric range is about ±8.4 million. Overflow, rounding, tiny numbers, scientific formatting and transcendental results can differ from BASIC V2.
- Compatibility gaps include internal ROM entry points and byte signatures, exact power-up RAM contents and timing, full-screen logical-line editing, some PETSCII graphics and modifier combinations, string garbage collection, BASIC error handling, multidimensional and string arrays, and runtime stack limits. Machine code that relies on specific ROM bytes or timings needs separate testing.
- The serial routines have bounded waits and report absent devices. Real-drive transfer timing, cartridges and physical hardware need validation. The WasBas example does not attach a drive. Tape and RS-232 are unsupported.

## Differential tests

With privately supplied reference images, run `python compare.py path/to/basic.bin path/to/kernal.bin`. The reference test expects a ROM with its keyboard input loop at $E5CD. It runs both firmware sets with a small simulated bus, supplies the same commands, compares stored program bytes, selected pointers, colors and normalized console output, and exits nonzero on any difference. It strips input echo and the prompt, treats cursor-right as a space, and ignores surrounding carriage returns. It does not compare timing, internal registers, disk activity or every output pixel. The test corpus is a regression sample. It cannot certify full software compatibility.

The implementation uses the [annotated reference collection](https://github.com/androdev4u/c64rom) to understand the relationships between reset, BASIC vectors, the editor and hardware. Interface references include the [KERNAL API](https://www.pagetable.com/c64ref/kernal/), [memory map](https://www.pagetable.com/c64ref/c64mem/), [keyboard matrix](https://www.c64-wiki.com/wiki/Keyboard), [BASIC tokens](https://www.c64-wiki.com/wiki/BASIC_token), [numeric representation](https://www.c64-wiki.com/wiki/Floating_point_arithmetic) and [serial timing](https://www.devili.iki.fi/Computers/Commodore/C64/Programmers_Reference/Chapter_6/page_365.html). Reference materials remain separate from this MIT-licensed work.
