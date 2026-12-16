# Aura BASIC 64 firmware

## Purpose

Build an independent MIT-licensed replacement ROM set for the WasBas C64 example.

## Ownership

- `kernal.s`, `screen.s`, `keyboard.s` and `serial.s` own reset, vectors, console and devices. `basic.s`, `eval.s` and `math.s` own the interpreter. `font.hex` owns the ROM glyphs.
- `build.py` assembles and packages the matched pair, character ROM and generated WasBas module. `README.md` lists the build and compatibility limits.

## Local Contracts

- Keep the 8 KiB BASIC, 8 KiB KERNAL and 4 KiB character images reproducible. The open ROM executes on the CPU without the Mini BASIC monitor traps.
- Keep reference images, disassembly text and external symbols out of production inputs and archives. Document observable differences. A passing fixture set cannot establish universal compatibility.

## Work Guidance

- Follow `README.md` to regenerate the module. Then regenerate the gallery per the parent guide. Use py65 as a development tool only.

## Verification

- Run `python -m unittest -v test_rom` here and `python build.py --check ../examples/c64/openrom.bas`. Verify `TestC64OpenROM` in the parent examples package. For local reference images use `compare.py`.

## Child DOX Index

No child guides.
