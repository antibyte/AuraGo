package examples

import (
	"testing"
	"time"

	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
)

// Test the same BASIC modules that the IDE loads. A graphics command trace
// cannot establish CPU flags, RAM banking or the result of a SYS call.
func TestC64Machine(t *testing.T) {
	d, ok := Get("c64", "en")
	if !ok {
		t.Fatal("missing C64 gallery example")
	}
	p := project.FromFiles(d.Files)
	for i, f := range p.Files {
		if f.Path == p.Entry {
			p.Files[i].Text = c64Probe
		}
	}
	r := compiler.IR(t.Context(), p, ir.L1, ir.ProfileIDERun)
	if r.Module == nil {
		t.Fatal(r.Diagnostics)
	}
	out := interp.Run(t.Context(), r.Module, interp.Options{MaxSteps: 30000000, Timeout: time.Minute})
	if out.Stop != interp.StopDone || out.ExitCode != 0 || out.Stdout != "OK\n" {
		t.Fatalf("C64 probe stopped with %s and output %q%s", out.Stop, out.Stdout, runDetail(out))
	}
}

const c64Probe = `Import Board
Import Alu
Import Cpu
Import Machine
Import Terminal
Import Charset
Import Mini
Import Expressions
Import Flight

Sub TypeLine(s As String)
    Dim j As Integer
    For j = 1 To Len(s)
        EditorKey Asc(Mid(s,j,1))
    Next
    EditorKey 13
End Sub

Dim i As Integer, legal As Integer
MakeFont
CpuTables
BootMachine
MachineFrame
If pc <> &HE020 Or activeCpu <> 0 Or sp <> 255 Then Print "reset vector"
For i = 0 To 255
    ResetCpu
    pc = &H800
    ram(pc) = i
    ram(pc+1) = 64
    ram(pc+2) = 4
    CpuStep
    If fault < 0 Then legal += 1
Next
If legal <> 237 Then Print "opcode count", legal
BootMachine
MachineFrame
Wr &HE000, 99
If Rd(&HE000) <> &H78 Then Print "ROM"
Wr 1, 48
If Rd(&HE000) <> 99 Then Print "RAM under ROM"
Wr &HD020, 77
Wr 1, 55
If Rd(&HD020) <> 254 Or ram(&HD020) <> 77 Then Print "I/O overlay"
Wr &HD800, 127
If inkram(0) <> 15 Then Print "color RAM"
Wr &HDC00, 253
matrix(1) = 251
If Rd(&HDC01) <> 251 Then Print "CIA keyboard"
Wr &HDC00, 255

' Binary overflow, decimal carry and borrow.
ra = 127
flags = 32
Add8 1
If ra <> 128 Or flags <> 224 Then Print "overflow"
ra = 73
flags = 40
Add8 81
If ra <> 0 Or (flags And 1) = 0 Then Print "decimal ADC"
Sub8 1
If ra <> 153 Or (flags And 1) <> 0 Then Print "decimal SBC"

' Pointer wraps in zero page. The NMOS indirect JMP wraps within a page.
ram(255) = 32
ram(&H2F21) = 92
pc = &HC100
HexBytes ram, pc, "A001B1FF6CFF11"
ram(&H11FF) = 52
ram(&H1100) = 18
ram(&H1200) = 42
CpuStep
CpuStep
If ra <> 92 Then Print "indirect indexed"
CpuStep
If pc <> &H1234 Then Print "indirect JMP"

' JSR, stack operations, RTS, and a BRK/RTI round trip through the IRQ vector.
HexBytes ram, &HC100, "2008C100EAEAEAEAA94048A9006860"
pc = &HC100
For i = 1 To 6
    CpuStep
Next
If ra <> 64 Or pc <> &HC103 Or sp <> 255 Then Print "subroutine"
CpuStep
If pc <> &HE030 Or (ram(509) And 16) = 0 Then Print "BRK"
CpuStep
If pc <> &HC105 Or sp <> 255 Then Print "RTI"

' Timer A raises an IRQ and reading the ICR clears it.
Wr &HDC04, 2
Wr &HDC05, 0
Wr &HDC0D, 129
Wr &HDC0E, 25
TickBoard 4
If irqLine = 0 Or Rd(&HDC0D) <> 129 Then Print "timer IRQ"
If irqLine <> 0 Then Print "ICR acknowledgment"
TypeLine "10 A=2+3*4"
TypeLine "20 POKE 53280,A+1"
TypeLine "30 PRINT A"
TypeLine "RUN"
RunLines
If runningBasic Or vic(32) <> 15 Then Print "mini BASIC"
TypeLine "M 0-99 A9"
If Not badExpr Then Print "invalid address"
TypeLine "10 A=A+1"
TypeLine "20 IF A<8 THEN 10"
TypeLine "30 END"
TypeLine "RUN"
For i = 1 To 5
    RunLines
Next
If runningBasic Or variables(0) <> 8 Then Print "conditional loop"
TypeLine "M C000 A9058D20D060"
TypeLine "SYS 49152"
MachineFrame
If activeCpu <> 0 Or vic(32) <> 5 Then Print "machine code editor"
LaunchFlight
stick = 231
MachineFrame
If fault >= 0 Or vic(0) <> 143 Or sid(4) <> 65 Or ram(252) <> 1 Then Print "flight input"
stick = 255
MachineFrame
If vic(0) <> 143 Or sid(4) <> 64 Or ram(252) <> 2 Then Print "flight release"
Print "OK"
`
