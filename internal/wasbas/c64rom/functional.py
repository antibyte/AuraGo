# SPDX-License-Identifier: MIT
"""Optional Klaus Dormann functional test on the gallery's Release Wasm CPU."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import tempfile

# Unmodified upstream bin_files/6502_functional_test.bin. No network access.
IMAGE_HASH = "fa12bfc761e6f9057e4cc01a665a7b800ff01ae91f598af1e39a1201d01953fd"
# The last step executes the JMP to itself at the success trap.
EXPECTED = (0x3469, 30646177, 96241367, -1)

PREAMBLE = """Import Board
Import Cpu
Import Alu
CpuTables
PowerOn
Wr 1,48
Dim i As Integer, lastpc As Integer, total As Integer
"""

RUN = """
ResetCpu
pc = &H0400
For i = 1 To 35000000
    lastpc = pc
    CpuStep
    total += ticks
    If pc = lastpc Or fault >= 0 Then Exit For
Next
Print pc
Print i
Print total
Print fault
"""

# The compiled probe imports only UTF-16 console output and error reporting.
NODE = """
const fs = require('node:fs');
const mod = new WebAssembly.Module(fs.readFileSync(process.argv[1]));
let output = '';
const wb = {
    print_str(ptr, len) {
        output += String.fromCharCode(...new Uint16Array(ex.memory.buffer, ptr, len));
    },
    rt_error(...args) { throw new Error('WasBas error ' + args); }
};
const ex = new WebAssembly.Instance(mod, {wb}).exports;
ex.wb_set_fuel(10000000);
let status = ex.wb_main();
let yields = 0;
while (status === 1 && ++yields < 10000) {
    ex.wb_set_fuel(10000000);
    status = ex.wb_resume();
}
if (status !== 0) throw new Error('WasBas status ' + status);
console.log(JSON.stringify(output));
"""


def check_functional(compiler, gallery, binary):
    data = binary.read_bytes()
    if hashlib.sha256(data).hexdigest() != IMAGE_HASH:
        raise ValueError(f"unrecognized functional image, expected SHA256 {IMAGE_HASH}")
    # Leave the 6510 I/O port at $00/$01 in all-RAM mode.
    lines = [PREAMBLE]
    for i in range(2, len(data), 192):
        block = data[i:i+192]
        if not any(block):
            continue
        if len(set(block)) == 1:
            lines.append(f"For i={i} To {i+len(block)-1}\nram(i)={block[0]}\nNext")
        else:
            lines.append(f'HexBytes ram,{i},"{block.hex().upper()}"')
    lines.append(RUN)
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp)
        for mod in ("cpu.bas", "board.bas", "alu.bas"):
            shutil.copyfile(gallery / mod, path / mod)
        (path / "main.bas").write_bytes("\n".join(lines).encode("ascii"))
        wasm = path / "test.wasm"
        subprocess.run([*compiler, "build", "--profile", "release", "-o", str(wasm),
                        str(path)], timeout=150, check=True)
        result = subprocess.run(["node", "-e", NODE, str(wasm)], text=True,
                                stdout=subprocess.PIPE, timeout=180, check=True)
    actual = tuple(map(int, json.loads(result.stdout).split()))
    if actual != EXPECTED:
        raise AssertionError(f"PC, instructions, cycles, fault: {actual}, expected {EXPECTED}")
    print(f"6502 functional: PC ${actual[0]:04X}, {actual[1]} instructions, {actual[2]} cycles")
