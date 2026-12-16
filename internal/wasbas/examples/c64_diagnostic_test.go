package examples

import (
	"testing"
	"time"

	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
)

// Boot the embedded images and run the very same PRG as the gallery's F6.
// The CPU must finish the BASIC program, including the SYS payload, itself.
func TestC64Diagnostic(t *testing.T) {
	d, ok := Get("c64", "en")
	if !ok {
		t.Fatal("missing C64 gallery example")
	}
	p := project.FromFiles(d.Files)
	for i, f := range p.Files {
		if f.Path == p.Entry {
			p.Files[i].Text = c64Diagnostic
		}
	}
	r := compiler.IR(t.Context(), p, ir.L1, ir.ProfileIDERun)
	if r.Module == nil {
		t.Fatal(r.Diagnostics)
	}
	out := interp.Run(t.Context(), r.Module, interp.Options{MaxSteps: 450000000, Timeout: 4 * time.Minute})
	if out.Stop != interp.StopDone || out.ExitCode != 0 || out.Stdout != "OK\n" {
		t.Fatalf("diagnostic stopped with %s and output %q%s", out.Stop, out.Stdout, runDetail(out))
	}
}

const c64Diagnostic = `Import Board
Import Cpu
Import Alu
Import Machine

CpuTables
PowerOn
' One-shot reload, multiple A underflows in one instruction, chained B.
Wr &HDC04,2
Wr &HDC05,0
Wr &HDC0E,25
TickBoard 7
If Rd(&HDC04) <> 2 Or (Rd(&HDC0E) And 1) <> 0 Then Print "one shot"
Dim v As Integer = Rd(&HDC0D)
Wr &HDC04,1
Wr &HDC06,4
Wr &HDC07,0
Wr &HDC0F,81
Wr &HDC0E,17
TickBoard 7
If Rd(&HDC04) <> 0 Or Rd(&HDC06) <> 1 Then Print "chained timer"
Wr &HDC0E,0
Wr &HDC0F,0
Wr &HDD04,1
Wr &HDD05,0
Wr &HDD0E,17
TickBoard 2
If nmiPending <> 0 Then Print "masked NMI"
Wr &HDD0D,129
If nmiPending = 0 Then Print "NMI on enabling a pending source"
nmiPending = 0
TickBoard 4
If nmiPending <> 0 Or Rd(&HDD0D) <> 129 Then Print "NMI not edge triggered"
TickBoard 2
If nmiPending <> 1 Then Print "NMI not rearmed"

PowerOn
ResetCpu
Wr &HD012,1
Wr &HD01A,1
TickBoard 63
If Rd(&HD019) <> 241 Or irqLine = 0 Then Print "raster IRQ"
pc = &HC100
HexBytes ram, pc, "0E19D0"
CpuStep
If irqLine <> 0 Or Rd(&HD019) <> 112 Then Print "RMW IRQ acknowledge"
Wr &HD016,0
Wr &HD018,0
If Rd(&HD016) <> 192 Or Rd(&HD018) <> 1 Or Rd(&HD01A) <> 241 Then Print "VIC masks"
vic(30) = 9
Wr &HD01E,0
If Rd(&HD01E) <> 9 Then Print "collision read only"
If Rd(&HD01E) <> 0 Then Print "collision latch"

' Composite opcodes, including a decimal ARR with a carry correction.
pc = &HC100
HexBytes ram, pc, "6BFF6BFFCB02"
flags = 32
ra = 128
CpuStep
If ra <> 64 Or flags <> 97 Then Print "binary ARR"
ra = 153
flags = 40
CpuStep
If ra <> 162 Or flags <> 105 Then Print "decimal ARR"
ra = 255
rx = 1
CpuStep
If rx <> 255 Or (flags And 129) <> 128 Then Print "AXS"

StartDiagnostic
Dim i As Integer
For i = 1 To 110
    MachineFrame
    If checkState < 0 Or checkState = 3 Or fault >= 0 Then Exit For
Next
If checkState <> 3 Or ram(49152) <> 165 Or vic(32) <> 5 Or fault >= 0 Then Print "test failed",checkState,pc,fault
For i = 49168 To 49177
    If ram(i) <> 1 Then Print "machine group", i-49167
Next
If ram(1024+19*40) <> 1 Or ram(1025+19*40) <> 12 Then Print "missing result on screen"
BootOpenRom
If checkState <> 0 Or ram(49152) <> 0 Then Print "stale result"
Print "OK"
`
