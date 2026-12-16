package examples

import (
	"testing"
	"time"

	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
)

// Run the actual gallery ROM on the WasBas 6510, including physical raster
// detection, CIA timer interrupts and console input. No monitor callbacks.
func TestC64OpenROM(t *testing.T) {
	d, ok := Get("c64", "en")
	if !ok {
		t.Fatal("missing C64 gallery example")
	}
	p := project.FromFiles(d.Files)
	for i, f := range p.Files {
		if f.Path == p.Entry {
			p.Files[i].Text = openROMProbe
		}
	}
	r := compiler.IR(t.Context(), p, ir.L1, ir.ProfileIDERun)
	if r.Module == nil {
		t.Fatal(r.Diagnostics)
	}
	out := interp.Run(t.Context(), r.Module, interp.Options{
		Keys: "POKE53280,3\r", MaxSteps: 120000000, Timeout: 2 * time.Minute,
	})
	if out.Stop != interp.StopDone || out.ExitCode != 0 || out.Stdout != "OK\n" {
		t.Fatalf("ROM stopped with %s and output %q%s", out.Stop, out.Stdout, runDetail(out))
	}
}

const openROMProbe = `Import Board
Import Cpu
Import Alu
Import Keyboard
Import Machine

CpuTables
BootOpenRom
If externalRom <> 2 Or pc <> &HFCE2 Then Print "no reset"
Dim i As Integer
For i = 1 To 12
    MachineFrame
    If activeCpu = 0 Or vic(32) = 3 Then Exit For
    If WordAt(43) = 2049 Then TypeAhead
Next
If activeCpu = 0 Or fault >= 0 Then Print "fault", pc, fault
If ram(&H2A6) <> 1 Or ram(&HA2) = 0 Then Print "PAL timer"
If WordAt(43) <> 2049 Or WordAt(45) <> 2051 Then Print "BASIC pointers"
If vic(32) <> 3 Then Print "POKE failed", pc, ram(&HC6), ram(&H200)
Wr &HA000, 42
Wr &HE000, 43
If WordAt(&HA000) <> &HE394 Or Rd(&HE000) <> &H78 Then Print "ROM"
Wr 1, 48
If Rd(&HA000) <> 42 Or Rd(&HE000) <> 43 Then Print "banking"
Print "OK"
`
