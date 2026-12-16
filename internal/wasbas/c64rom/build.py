# SPDX-License-Identifier: MIT
"""Two-pass front end for py65. Assemble, range-check and package the ROMs."""

import argparse
import hashlib
from pathlib import Path
import re
import zipfile

from py65.assembler import Assembler
from py65.devices.mpu6502 import MPU

ROOT = Path(__file__).resolve().parent
SOURCES = ("kernal.s", "screen.s", "keyboard.s", "serial.s", "basic.s", "eval.s", "math.s")
ENCODER = Assembler(MPU())
INVERSE = dict(zip("eq ne cc cs pl mi vc vs".split(), "ne eq cs cc mi pl vs vc".split()))


def assemble():
    symbols = {}
    memory = {}
    for emit in (False, True):
        pc = 0

        def value(expr):
            expr = expr.strip()
            if expr.startswith("<"):
                return value(expr[1:]) & 255
            if expr.startswith(">"):
                return value(expr[1:]) >> 8
            match = re.fullmatch(r"(\w+|\$[\da-fA-F]+)([+-]\d+)?", expr)
            if not match:
                raise ValueError(f"invalid operand {expr}")
            key, offset = match.groups()
            if key.startswith("$"):
                n = int(key[1:], 16)
            elif key.isdigit():
                n = int(key)
            else:
                n = symbols[key] if emit else symbols.get(key, 0x8000)
            return n + int(offset or 0)

        def encode(op, arg):
            if op in (".byte", ".word"):
                width = 1 if op == ".byte" else 2
                return b"".join(value(e).to_bytes(width, "little") for e in arg.split(","))
            if op == ".text":
                if not arg.startswith('"') or not arg.endswith('"'):
                    raise ValueError("expected a quoted ASCII string")
                return arg[1:-1].encode("ascii")
            if op.startswith("j") and op[1:] in INVERSE:
                # A long conditional branch skips one absolute JMP.
                return encode("b" + INVERSE[op[1:]], str(pc + 5)) + encode("jmp", arg)
            if not arg:
                return bytes(ENCODER.assemble(op, pc))
            operand = re.fullmatch(r"([#(]?)([^,)]+)(.*)", arg)
            prefix, expr, suffix = operand.groups()
            n = value(expr)
            if not 0 <= n <= (255 if prefix == "#" else 65535):
                raise ValueError("operand out of range")
            if emit and op[0] == "b" and op[1:] in INVERSE and not -128 <= n-pc-2 < 128:
                raise ValueError(f"branch out of range ({n-pc-2}), use j{op[1:]}")
            return bytes(ENCODER.assemble(f"{op} {prefix}${n:02X}{suffix}", pc))

        for filename in SOURCES:
            for no, raw in enumerate((ROOT / filename).read_text("utf8").splitlines(), 1):
                line = raw.partition(";")[0].strip()
                if not line:
                    continue
                try:
                    if line.endswith(":") or " = " in line:
                        key, addr = (line[:-1], pc) if line.endswith(":") else (
                            line.split(" = ")[0], value(line.split(" = ")[1]))
                        if not emit and key in symbols:
                            raise ValueError(f"duplicate {key}")
                        if emit and symbols[key] != addr:
                            raise ValueError(f"unstable address of {key}")
                        symbols[key] = addr
                        continue
                    op, _, arg = line.partition(" ")
                    if op == ".org":
                        pc = value(arg)
                        continue
                    data = encode(op, arg.strip())
                    if emit:
                        for i, b in enumerate(data, pc):
                            if not (0xa000 <= i < 0xc000 or 0xe000 <= i < 0x10000):
                                raise ValueError(f"outside ROM at {i:04X}")
                            if i in memory:
                                raise ValueError(f"overlap at {i:04X}")
                            memory[i] = b
                    pc += len(data)
                except Exception as exc:
                    raise ValueError(f"{filename}:{no} at ${pc:04X} {line}: {exc}") from exc
    return memory, symbols


def font():
    # 128 uppercase/graphics cells, then lowercase replacements for A-Z.
    data = bytes.fromhex((ROOT / "font.hex").read_text("ascii"))
    if len(data) != 1024 + 26 * 8:
        raise ValueError("bad font size")
    upper = data[:1024]
    lower = bytearray(upper)
    lower[8:27*8] = data[1024:]
    lower[65*8:91*8] = upper[8:27*8]
    return b"".join(bank + bytes(b ^ 255 for b in bank) for bank in (upper, lower))


def build():
    memory, labels = assemble()
    images = {"chargen.bin": font()}
    for name, base in (("basic", 0xa000), ("kernal", 0xe000)):
        images[name + ".bin"] = bytes(memory.get(i, 255) for i in range(base, base + 8192))
    return images, labels


def module(images):
    lines = ["' Generated from the MIT-licensed c64rom sources by build.py.",
             "' Empty ROM blocks read as $FF.", "Import Board", "",
             "Public Sub LoadOpenRom()", "    Dim i As Integer",
             "    For i = 0 To 8191", "        firmware(&HA000+i) = 255",
             "        firmware(&HE000+i) = 255", "    Next"]
    for name, target, base in (("basic", "firmware", 0xa000), ("kernal", "firmware", 0xe000),
                               ("chargen", "glyph", 0)):
        image = images[name + ".bin"]
        for pos in range(0, len(image), 96):
            block = image[pos:pos+96]
            if base and all(b == 255 for b in block):
                continue
            lines.append(f'    HexBytes {target}, &H{base+pos:04X}, "{block.hex().upper()}"')
    lines += ["End Sub", ""]
    return "\n".join(lines).encode("ascii")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path)
    target = parser.add_mutually_exclusive_group()
    target.add_argument("--wasbas", type=Path, help="write the gallery module")
    target.add_argument("--check", type=Path, help="verify the gallery module")
    opt = parser.parse_args()
    images, labels = build()
    hashes = "".join(f"{hashlib.sha256(data).hexdigest()}  {name}\n"
                     for name, data in images.items())
    print(hashes, end="")
    if opt.wasbas:
        opt.wasbas.write_bytes(module(images))
    if opt.check and opt.check.read_bytes() != module(images):
        raise SystemExit(f"{opt.check} is stale")
    if opt.out:
        opt.out.mkdir(exist_ok=True, parents=True)
        files = {**images, "SHA256SUMS": hashes.encode(),
                 "symbols.txt": "".join(f"{a:04X} {s}\n" for s, a in
                                         sorted(labels.items())).encode()}
        for name, data in files.items():
            (opt.out / name).write_bytes(data)
        for name in (*SOURCES, "font.hex", "build.py", "test_rom.py", "compare.py", "README.md",
                     "LICENSE", "requirements.txt"):
            files[name] = (ROOT / name).read_bytes()
        files["openrom.bas"] = module(images)
        with zipfile.ZipFile(opt.out / "aurago-c64-rom.zip", "w") as archive:
            for name, data in sorted(files.items()):
                entry = zipfile.ZipInfo(name)
                entry.create_system = 3
                entry.external_attr = 0o100644 << 16
                archive.writestr(entry, data, zipfile.ZIP_DEFLATED, 9)


if __name__ == "__main__":
    main()
