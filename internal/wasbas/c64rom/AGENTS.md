# Aura BASIC 64 firmware

## Purpose

Build an independent MIT-licensed replacement ROM set for the WasBas C64 example.

## Ownership

- `kernal.s`, `screen.s`, `keyboard.s` and `serial.s` own reset, vectors, console and devices. `basic.s`, `eval.s`, `arrays.s` and `math.s` own the interpreter. `font.hex` owns the ROM glyphs.
- `diagnostic.bas` and `diagnostic.s` form the public F6 self-test. `diagnose.py` combines independent ROM tests, CPU traces and WasBas integration checks. `functional.py` optionally runs a user-supplied 6502 functional image.
- `build.py` assembles and packages the matched pair, character ROM and generated WasBas module. `README.md` lists the build and compatibility limits.

## Local Contracts

- Keep the 8 KiB BASIC, 8 KiB KERNAL and 4 KiB character images reproducible. The open ROM executes on the CPU without the Mini BASIC monitor traps.
- Keep reference images, disassembly text and external symbols out of production inputs and archives. Document observable differences. A passing fixture set cannot establish universal compatibility.
- Keep the PRG and gallery payload identical. F6 must run through the actual reset, keyboard queue, RUN and SYS paths. Check completion markers, timeouts and a deliberate failure. Keep the tests offline and leave independent reference mismatches visible.

## Work Guidance

- Follow `README.md` to regenerate the module. Then regenerate the gallery per the parent guide. Use py65 as a development tool only.

## Verification

- Run `python diagnose.py` here after regenerating the gallery. Use `--rom-only` for extracted firmware packages. `--reference BASIC KERNAL` and `--functional IMAGE` require local test inputs. See the README for the exact scope.

## Child DOX Index

No child guides.
