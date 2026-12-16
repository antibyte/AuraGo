# SPDX-License-Identifier: MIT
"""Compare WasBas 6510 instruction results with py65 and NMOS opcode models."""
from pathlib import Path
import shutil
import subprocess
import tempfile

from py65.devices.mpu6502 import MPU

ROOT = Path(__file__).resolve().parent
MEMORY = (0x20, 0x23, 2, 0x26, 0x13, 0x3320, 0x3323, 0x3402,
          0x3326, 0x3413, 0x3360, 0x3336, 0x3423, 0x1f7, 0x1f8, 0x1f9)
FIELDS = ("fault", "A", "X", "Y", "P", "SP", "PC", "cycles",
          *(f"${p:04X}" for p in MEMORY))
STATES = ((0, 3, 6, 0x20, 0), (255, 226, 243, 0xe7, 128),
          (0x79, 3, 6, 0x29, 0x19), (0x50, 226, 243, 0x6a, 0x51))
HALTS = {0x02, 0x12, 0x22, 0x32, 0x42, 0x52, 0x62, 0x72, 0x92, 0xb2, 0xd2, 0xf2}
UNSTABLE = {0x8b, 0x93, 0x9b, 0x9c, 0x9e, 0x9f, 0xab}


def unofficial(cpu, op):
    """Use documented sub-operations wherever possible, independent of WasBas."""
    p = cpu.pc
    mem = cpu.memory
    cross = cpu.x > 0xdf
    xaddr = 0x3320 + cpu.x
    yaddr = 0x3320 + cpu.y
    zx = (32 + cpu.x) & 255
    zy = (32 + cpu.y) & 255
    indirect = 0x3330 + cpu.y

    def execute(code, operand):
        mem[p:p+3] = bytes([code, operand & 255, operand >> 8])
        cpu.pc = p
        cpu.step()

    # Each entry records the effective address, instruction length and cost.
    modes = {3: (0x3360, 2, 8), 7: (32, 2, 5), 15: (0x3320, 3, 6),
             19: (indirect, 2, 8), 23: (zx, 2, 6), 27: (yaddr, 3, 7),
             31: (xaddr, 3, 7)}
    pairs = {0: (0x0e, 0x0d), 1: (0x2e, 0x2d), 2: (0x4e, 0x4d),
             3: (0x6e, 0x6d), 6: (0xce, 0xcd), 7: (0xee, 0xed)}
    group = op >> 5
    if group in pairs and op & 31 in modes:
        address, size, cycles = modes[op & 31]
        for code in pairs[group]:
            execute(code, address)
    elif op in (0x83, 0x87, 0x8f, 0x97):
        address, size, cycles = {0x83: (0x3360, 2, 6), 0x87: (32, 2, 3),
                                 0x8f: (0x3320, 3, 4), 0x97: (zy, 2, 4)}[op]
        mem[address] = cpu.a & cpu.x
    elif op in (0xa3, 0xa7, 0xaf, 0xb3, 0xb7, 0xbf, 0xbb):
        address, size, cycles = {
            0xa3: (0x3360, 2, 6), 0xa7: (32, 2, 3), 0xaf: (0x3320, 3, 4),
            0xb3: (indirect, 2, 5+cross), 0xb7: (zy, 2, 4),
            0xbf: (yaddr, 3, 4+cross), 0xbb: (yaddr, 3, 4+cross)}[op]
        execute(0xa9, mem[address] & (cpu.sp if op == 0xbb else 255))
        cpu.x = cpu.a
        if op == 0xbb:
            cpu.sp = cpu.a
    elif op in (0x0b, 0x2b, 0x4b, 0x6b, 0xcb, 0xeb):
        size, cycles = 2, 2
        if op == 0xeb:
            execute(0xe9, 32)
        elif op == 0xcb:
            left = cpu.a & cpu.x
            cpu.x = left
            execute(0xe0, 32)
            cpu.x = (left - 32) & 255
        else:
            execute(0x29, 32)
            if op in (0x0b, 0x2b):
                cpu.p = (cpu.p & 254) | (cpu.a >> 7)
            elif op == 0x4b:
                execute(0x4a, 0)
            else:
                # The fixed operand is $20. The decimal corrections cannot
                # fire here. Additional masks belong in the board tests.
                execute(0x6a, 0)
                cpu.p &= 0xbe
    elif op in (0x1a, 0x3a, 0x5a, 0x7a, 0xda, 0xfa):
        size, cycles = 1, 2
    elif op in (0x80, 0x82, 0x89, 0xc2, 0xe2):
        size, cycles = 2, 2
    elif op in (4, 0x44, 0x64):
        size, cycles = 2, 3
    elif op in (0x14, 0x34, 0x54, 0x74, 0xd4, 0xf4):
        size, cycles = 2, 4
    elif op in (0x0c, 0x1c, 0x3c, 0x5c, 0x7c, 0xdc, 0xfc):
        size, cycles = 3, 4 + int(op != 0x0c and cross)
    else:
        raise AssertionError(f"unclassified opcode {op:02x}")
    cpu.pc, cpu.processorCycles = p + size, cycles


def expected(state, op):
    a, x, y, flags, value = STATES[state]
    mem = bytearray(65536)
    cpu = MPU(memory=mem, pc=0x20fd)
    cpu.a, cpu.x, cpu.y, cpu.p, cpu.sp = a, x, y, flags, 249
    for addr in MEMORY:
        mem[addr] = value
    mem[0xfffe:] = b"\x34\x12"
    mem[0x1f7:0x1fd] = bytes.fromhex("0080ff715260")
    mem[0x20:0x22] = b"\x30\x33"
    mem[0x23:0x25] = mem[2:4] = b"\x60\x33"
    mem[0x3321] = 0x62
    mem[cpu.pc:cpu.pc+3] = bytes([op, 32, 51])
    fault = -1
    if cpu.disassemble[op][0] != "???":
        cpu.step()
        # py65 1.2.0 lists DEC absolute as 3 cycles. NMOS uses 6.
        if op == 0xce:
            cpu.processorCycles = 6
    elif op in HALTS or op in UNSTABLE:
        fault = op
        cpu.pc += 1
    else:
        unofficial(cpu, op)
    return (fault, cpu.a, cpu.x, cpu.y, (cpu.p & 0xef) | 32, cpu.sp,
            cpu.pc, cpu.processorCycles, *(mem[addr] for addr in MEMORY))


def check_cpu(compiler, gallery):
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp)
        for name in ("alu.bas", "board.bas", "cpu.bas"):
            shutil.copyfile(gallery / name, path / name)
        shutil.copyfile(ROOT / "diag_cpu.bas", path / "main.bas")
        run = subprocess.run([*compiler, "run", "--max-steps", "30000000",
                              "--timeout-ms", "120000", str(path)], text=True,
                             stdout=subprocess.PIPE, timeout=180, check=True)
    total = len(STATES)*256
    lines = run.stdout.splitlines()
    if len(lines) != total:
        raise AssertionError(f"CPU trace incomplete, {len(lines)} of {total} rows")
    errors = 0
    for i, line in enumerate(lines):
        case, op = divmod(i, 256)
        row = tuple(map(int, line.split(",")))
        if len(row) != 2 + len(FIELDS) or row[:2] != (case, op):
            raise AssertionError(f"malformed trace row {i}: {line[:160]}")
        want = expected(case, op)
        if row[2:] == want:
            continue
        if errors < 16:
            diff = [f"{name}={v} expected {w}" for name, v, w in zip(FIELDS, row[2:], want) if v != w]
            print(f"CPU ${op:02X} state {case} " + ", ".join(diff))
        errors += 1
    print(f"6510: {total-errors}/{total} single steps including trap behavior")
    return errors


if __name__ == "__main__":
    import sys
    raise SystemExit(int(bool(check_cpu([sys.argv[1]], ROOT.parent / "examples/c64"))))
