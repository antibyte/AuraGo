package examples

import (
	"bytes"
	"encoding/binary"
	"fmt"
	"strings"
	"testing"
	"time"

	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
)

// Test the actual media modules in the embedded projects. All data is synthetic.
// Runs of padding keep even a full disk image small in the BASIC source.
func imageLiteral(b []byte) string {
	var s strings.Builder
	s.WriteString("fixture = \"\"\n")
	// Flush groups of runs to bound temporary strings in sparse disk fixtures.
	var part strings.Builder
	flush := func() {
		if part.Len() == 0 {
			return
		}
		s.WriteString("segmentBytes = \"\"\n")
		s.WriteString(part.String())
		s.WriteString("fixture = fixture & segmentBytes\n")
		part.Reset()
	}
	for len(b) > 0 {
		if part.Len() > 1800 {
			flush()
		}
		n := 1
		for n < len(b) && b[n] == b[0] {
			n++
		}
		if n > 3 {
			fmt.Fprintf(&part, "segmentBytes = segmentBytes & String(%d,Chr(%d))\n", n, b[0])
		} else if b[0] >= 32 && b[0] < 127 && b[0] != '"' {
			for n < len(b) && n < 160 && b[n] >= 32 && b[n] < 127 && b[n] != '"' {
				n++
			}
			fmt.Fprintf(&part, "segmentBytes = segmentBytes & \"%s\"\n", b[:n])
		} else {
			n = 1
			fmt.Fprintf(&part, "segmentBytes = segmentBytes & Chr(%d)\n", b[0])
		}
		b = b[n:]
	}
	flush()
	return s.String()
}

func runMediaProbe(t *testing.T, id, src string) {
	t.Helper()
	d, ok := Get(id, "en")
	if !ok {
		t.Fatal(id)
	}
	p := project.FromFiles(d.Files)
	for i, f := range p.Files {
		if f.Path == p.Entry {
			p.Files[i].Text = src + "\nPrint \"OK\"\n"
		}
	}
	r := compiler.IR(t.Context(), p, ir.L1, ir.ProfileIDERun)
	if r.Module == nil {
		t.Fatal(r.Diagnostics)
	}
	out := interp.Run(t.Context(), r.Module, interp.Options{MaxSteps: 400000000, Timeout: 2 * time.Minute})
	if out.Stop != interp.StopDone || out.ExitCode != 0 || out.Stdout != "OK\n" {
		t.Fatalf("%s after %d steps: %q%s", out.Stop, out.Steps, out.Stdout, runDetail(out))
	}
}

func zxBlock(flag byte, data []byte) []byte {
	n := len(data) + 2
	b := []byte{byte(n), byte(n >> 8), flag}
	for _, v := range data {
		flag ^= v
	}
	return append(append(b, data...), flag)
}

func zxHeader(kind byte, n, addr int) []byte {
	b := make([]byte, 17)
	b[0] = kind
	copy(b[1:], "SAMPLE    ")
	binary.LittleEndian.PutUint16(b[11:], uint16(n))
	binary.LittleEndian.PutUint16(b[13:], uint16(addr))
	binary.LittleEndian.PutUint16(b[15:], uint16(n))
	return b
}

func TestSpectrumMediaBoot(t *testing.T) {
	// 10 LOAD "" CODE, 20 BORDER 2, no automatic start line. The ROM
	// must execute BASIC and request the next pair of tape blocks itself.
	program := []byte{0, 10, 5, 0, 0xef, '"', '"', 0xaf, 13, 0, 20, 9, 0, 0xe7, '2', 14, 0, 0, 2, 0, 0, 13}
	tap := append(zxBlock(0, zxHeader(0, len(program), 32768)), zxBlock(255, program)...)
	tap = append(tap, zxBlock(0, zxHeader(3, 3, 49152))...)
	tap = append(tap, zxBlock(255, []byte{0, 255, 201})...)
	runMediaProbe(t, "zxspectrum", `Import Deck
Import ImageIO
Import Memory
Import Z80regs
Import Keys
Import Rom48
Dim fixture As String, segmentBytes As String, k As Integer
CpuTables
KeysInit
LoadRom mem
`+imageLiteral(tap)+`
If Not MountImage("boot.TAP",fixture) Then Print mediaError
If Not QueueFile(0,True) Then Print mediaError
For k = 1 To 200
    KeysScan
    DeckFrame
    If border = 2 And Not booting Then Exit For
Next
If border <> 2 Or Rd(23755+4) <> 239 Or Rd(49153) <> 255 Or Rd(49154) <> 201 Then Print "BORDER failed",deckStatus,pc,border,Rd16(23635),Rd(23759)
`)
}

func TestC64MediaBoot(t *testing.T) {
	// 10 POKE53280,3. Exercise the ROM keyboard buffer and BASIC pointers.
	prg := []byte{1, 8, 14, 8, 10, 0, 0x97, '5', '3', '2', '8', '0', ',', '3', 0, 0, 0}
	runMediaProbe(t, "c64", `Import Board
Import Alu
Import Cpu
Import Machine
Import ImageIO
Import C64Media
Dim fixture As String, segmentBytes As String, k As Integer
CpuTables
`+imageLiteral(prg)+`
If Not MountImage("test.prg",fixture) Then Print mediaError
If Not SelectProgram(0) Then Print mediaError
QueueProgram loadAddress,loadBytes,True
For k = 1 To 20
    MachineFrame
    If vic(32) = 3 Then Exit For
Next
If vic(32) <> 3 Then Print "POKE failed",programStatus,pc,vic(32)
`)
}

func TestEmulatorImageReaderCopies(t *testing.T) {
	a, _ := Get("c64", "en")
	b, _ := Get("zxspectrum", "en")
	reader := func(files []project.File, name string) string {
		for _, f := range files {
			if strings.HasSuffix(f.Path, "/"+name) {
				return f.Text
			}
		}
		t.Fatalf("missing shared file %s", name)
		return ""
	}
	for _, name := range []string{"imageio.bas", "panel.bas"} {
		if reader(a.Files, name) != reader(b.Files, name) {
			t.Fatalf("keep %s identical in the two standalone projects", name)
		}
	}
}

func c64ROMTape(payload []byte) []byte {
	tape := make([]byte, 20)
	copy(tape, "C64-TAPE-RAW")
	tape[12] = 1
	pulseByte := func(b byte) {
		tape = append(tape, 0x56, 0x42)
		odd := byte(1)
		for i := 0; i <= 8; i++ {
			if i == 8 {
				b = odd
			}
			odd ^= b & 1
			if b&1 == 0 {
				tape = append(tape, 0x30, 0x42)
			} else {
				tape = append(tape, 0x42, 0x30)
			}
			b >>= 1
		}
	}
	header := make([]byte, 192)
	header[0], header[2], header[3], header[4] = 3, 192, byte(len(payload)), 192
	copy(header[5:], "TAPE")
	for _, part := range [][]byte{header, payload} {
		for _, marker := range []byte{128, 0} {
			tape = append(tape, 0, 0x30, 0x20, 0)
			tape = append(tape, bytes.Repeat([]byte{0x30}, 64)...)
			for i := byte(9); i > 0; i-- {
				pulseByte(marker + i)
			}
			var check byte
			for _, v := range part {
				pulseByte(v)
				check ^= v
			}
			pulseByte(check)
			tape = append(tape, 0x56, 0x30)
		}
	}
	binary.LittleEndian.PutUint32(tape[16:], uint32(len(tape)-20))
	return tape
}

func TestC64MediaFormats(t *testing.T) {
	var probe strings.Builder
	probe.WriteString(`Import C64Media
Import ImageIO
Dim fixture As String, segmentBytes As String
`)
	good := func(name string, raw []byte, n int) {
		probe.WriteString(imageLiteral(raw))
		fmt.Fprintf(&probe, `If Not MountImage("%s",fixture) OrElse Not SelectProgram(0) Then
    Print "%s",mediaError
ElseIf loadAddress <> 49152 Or Len(loadBytes) <> %d Or Right(loadBytes,3) <> (Chr(0) & Chr(255) & Chr(96)) Then
    Print "payload %s"
End If
`, name, name, n, name)
	}
	bad := func(name string, raw []byte) {
		probe.WriteString(imageLiteral(raw))
		fmt.Fprintf(&probe, "If MountImage(%q,fixture) AndAlso SelectProgram(0) Then Print %q\n", name, name)
	}
	body := []byte{0, 255, 96}
	prg := append([]byte{0, 192}, body...)
	p00 := make([]byte, 26)
	copy(p00, "C64File\x00TEST")
	good("test.p00", append(p00, prg...), 3)
	t64 := make([]byte, 96)
	copy(t64, "C64 tape image file")
	t64[34], t64[36] = 1, 1
	copy(t64[64:], []byte{1, 130, 0, 192, 3, 192, 0, 0, 96})
	copy(t64[80:], "DEMO")
	good("test.t64", append(t64, body...), 3)
	bad("short.t64", t64)
	tape := c64ROMTape(body)
	good("test.tap", tape, 3)
	v0 := append([]byte(nil), tape[:20]...)
	v0[12] = 0
	v0 = append(v0, bytes.ReplaceAll(tape[20:], []byte{0, 0x30, 0x20, 0}, []byte{0})...)
	binary.LittleEndian.PutUint32(v0[16:], uint32(len(v0)-20))
	good("old.tap", v0, 3)
	tape[20+4+64+9*20+2] = 0x30
	bad("parity.tap", tape)
	for _, d := range []struct {
		name                        string
		sectors, dir, track, offset int
	}{
		{"disk.D64", 683, 358, 2, 21},
		{"disk.d71", 1366, 358, 36, 683},
		{"disk.d81", 3200, 39*40 + 3, 80, 79 * 40},
	} {
		disk := make([]byte, d.sectors*256)
		copy(disk[d.dir*256:], []byte{0, 255, 130, 1, 0, 'A', 160})
		copy(disk, []byte{byte(d.track), 0, 0, 192})
		copy(disk[256*d.offset:], []byte{0, 4, 0, 255, 96})
		good(d.name, disk, 255)
		if d.sectors == 683 {
			disk[0] = 1
			bad("loop.d64", disk)
			disk[d.dir*256], disk[d.dir*256+1] = 18, 1
			bad("directory.d64", disk)
		}
	}
	bad("wrap.prg", []byte{255, 255, 0, 96})
	bad("short.prg", []byte{1})
	runMediaProbe(t, "c64", probe.String())
}

func spectrumDSK(extended bool, payload []byte) []byte {
	const track = 4864
	disk := make([]byte, 256+40*track)
	copy(disk, "MV - CPCEMU Disk-File\r\nDisk-Info\r\n")
	disk[48], disk[49], disk[51] = 40, 1, 19
	if extended {
		copy(disk, "EXTENDED CPC DSK File\r\nDisk-Info\r\n")
		disk[51] = 0
	}
	for t := 0; t < 40; t++ {
		p := disk[256+t*track:]
		copy(p, "Track-Info\r\n")
		p[16], p[20], p[21] = byte(t), 2, 9
		if extended {
			disk[52+t] = 19
		}
		for j := 0; j < 9; j++ {
			h := p[24+j*8:]
			h[0], h[2], h[3] = byte(t), byte(9-j), 2
			if extended {
				h[7] = 2
			}
		}
	}
	sector := func(id int) []byte { return disk[256+track+256+(9-id)*512:] }
	dir := sector(1)
	copy(dir[1:], "BINARY  BIN")
	dir[15], dir[16] = 2, 2
	file := sector(5)
	copy(file, "PLUS3DOS\x1a")
	binary.LittleEndian.PutUint32(file[11:], uint32(128+len(payload)))
	file[15], file[16], file[19] = 3, byte(len(payload)), 192
	for _, v := range file[:127] {
		file[127] += v
	}
	copy(file[128:], payload)
	return disk
}

func TestSpectrumMediaFormats(t *testing.T) {
	var probe strings.Builder
	const imports = `Import Deck
Import ImageIO
Import ZXTape
Dim fixture As String, segmentBytes As String
`
	probe.WriteString(imports)
	good := func(name string, raw []byte) {
		probe.WriteString(imageLiteral(raw))
		fmt.Fprintf(&probe, `If Not MountImage("%s",fixture) Then
    Print "%s",mediaError
ElseIf mediaCount <> 1 Or HeaderWord(blockText(0),13) <> 49152 Or blockText(1) <> (Chr(0) & Chr(255) & Chr(201)) Then
    Print "payload %s"
End If
`, name, name, name)
	}
	bad := func(name string, raw []byte) {
		probe.WriteString(imageLiteral(raw))
		fmt.Fprintf(&probe, "If MountImage(%q,fixture) Or mediaCount <> 0 Then Print %q\n", name, name)
	}
	body := []byte{0, 255, 201}
	h := zxBlock(0, zxHeader(3, 3, 49152))
	b := zxBlock(255, body)
	tzx := append([]byte("ZXTape!\x1a\x01\x14\x30\x01T\x10\x00\x00"), h...)
	tzx = append(tzx, 20, 0, 0, 0, 0, 8, 0, 0, 5, 0, 0)
	tzx = append(tzx, b[2:]...)
	good("test.tzx", tzx)
	bad("short.tzx", tzx[:len(tzx)-1])
	tzx[len(tzx)-1] ^= 1
	bad("checksum.tzx", tzx)
	bad("orphan.tap", h)
	trd := make([]byte, 655360)
	copy(trd, "FILE    C")
	trd[10], trd[11], trd[13], trd[15] = 192, 3, 1, 1
	copy(trd[4096:], body)
	good("test.trd", trd)
	scl := append([]byte("SINCLAIR\x01"), trd[:14]...)
	scl = append(scl, trd[4096:4352]...)
	var sum uint32
	for _, v := range scl {
		sum += uint32(v)
	}
	scl = binary.LittleEndian.AppendUint32(scl, sum)
	good("test.scl", scl)
	scl[len(scl)-1] ^= 1
	bad("checksum.scl", scl)
	trd[15] = 160
	bad("range.trd", trd)
	// Each full DSK fixture has thousands of sparse fields. Keep construction
	// of unrelated images out of the same reference machine allocation budget.
	next := func() {
		runMediaProbe(t, "zxspectrum", probe.String())
		probe.Reset()
		probe.WriteString(imports)
	}
	next()
	good("test.dsk", spectrumDSK(false, body))
	next()
	dsk := spectrumDSK(true, body)
	good("extended.dsk", dsk)
	next()
	dsk[256+4864+256+4*512+127] ^= 1
	bad("checksum.dsk", dsk)
	runMediaProbe(t, "zxspectrum", probe.String())
}
