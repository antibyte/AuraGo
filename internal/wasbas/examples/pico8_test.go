package examples

import (
	"bytes"
	"compress/zlib"
	"encoding/binary"
	"fmt"
	"hash/crc32"
	"os"
	"strings"
	"testing"
)

const picoHarness = `Import Cartridge
Import Cover
Import VM
Import Hardware
Import Values
Import Writer
Import Glyphs
Import Roms
Import Tracker
Dim fixture As String, segmentBytes As String, j As Integer
InitHardware
InitFont
`

// Verify that the editable source files are the actual ROMs and drive all
// three games with the virtual gamepad through the guest interpreter.
func TestPicoCartridges(t *testing.T) {
	var p strings.Builder
	p.WriteString(picoHarness)
	for index, name := range []string{"neonwake", "moonorchard", "relayzero"} {
		data, err := os.ReadFile("../testdata/pico8/" + name + ".p8")
		if err != nil {
			t.Fatal(err)
		}
		data = bytes.ReplaceAll(data, []byte("\r\n"), []byte("\n"))
		if !bytes.Contains(data, []byte("SPDX-License-Identifier: MIT")) {
			t.Fatal(name)
		}
		p.WriteString(imageLiteral(data))
		fmt.Fprintf(&p, `If fixture<>GameCart(%d) Then Print "ROM drift: %s"
If Not ReadCartridge("test.p8",fixture) Then Print failure
BootLua sourceCode
RunTick
If song<>0 Or noteAt(0)<>1 Or noteAt(1)<>1 Or soundId(3)<>-1 Then Print "title music"
held(4) = 1
pressed(4) = True
RunTick
pressed(4) = False
held(1) = 1
For j = 1 To 4
    RunTick
Next
If failure<>"" Or frameNo<>6 Then Print failure,frameNo
If song<>0 Or noteAt(0)<2 Or noteAt(1)<2 Then Print "backing track"
`, index+1, name)
		switch index {
		case 0:
			p.WriteString(`If Not Truth(globals(Intern("playing"))) Or globals(Intern("x"))<=64 Then Print "race"
If Texel(24576,64,33)<>10 Then Print "sunset"
`)
		case 1:
			p.WriteString(`If globals(Intern("y"))>=104 Or globals(Intern("jumps"))<>1 Or soundId(3)<>0 Then Print "jump"
`)
		case 2:
			p.WriteString(`If CountItems(TableId(globals(Intern("bolts"))))<>1 Or soundId(3)<>0 Then Print "fire"
`)
		}
	}
	p.WriteString(`rom(12288) = 42
rom(8192) = 3
rom(12544) = 129
rom(12801) = 250
fixture = CartText()
If Not ReadCartridge("export.p8",fixture) Then Print failure
If fixture<>CartText() Or rom(12288)<>42 Or rom(8192)<>3 Or rom(12544)<>129 Or rom(12801)<>250 Then Print "export drift"
`)
	runMediaProbe(t, "pico8", p.String())
}

// Use one frame per note so an early pattern transition drops note 32.
// A busy effects channel must keep subsequent effects off the melody.
func TestPicoTracker(t *testing.T) {
	runMediaProbe(t, "pico8", picoHarness+`If Not ReadCartridge("test.p8",GameCart(1)) Then Print failure
BootLua sourceCode
waitingForAudio = True
RunTick
If noteAt(0)<>0 Then Print "advanced before activation"
waitingForAudio = False
For j = 0 To 63
    ram(&H3200+68*j+65) = 4
Next
StartSong 0,15
PlayFx 0,-1,0,0
PlayFx 1,-1,0,0
If soundId(0)<>2 Or soundId(3)<>1 Then Print "effect stole music"
For j = 1 To 32
    AdvanceSound
Next
If song<>0 Or noteAt(0)<>32 Then Print "last note"
AdvanceSound
If song<>1 Or noteAt(0)<>1 Then Print "next pattern"
For j = 1 To 32
    AdvanceSound
Next
If song<>0 Or noteAt(0)<>1 Then Print "song loop"
`)
}

func TestPicoGuest(t *testing.T) {
	runMediaProbe(t, "pico8", picoHarness+imageLiteral([]byte("assert(⬅️==0 and ➡️==1 and ⬆️==2 and ⬇️==3 and 🅾️==4 and ❎==5)"))+`If Not ReadCartridge("buttons.lua",fixture) Then Print failure
BootLua sourceCode
RunTick
If failure<>"" Then Print "buttons",failure
BootLua "function _update60() a=(a or 0)+1 end function _draw() cls() pset(a,1,7) end"
RunTick
RunTick
If failure<>"" Or hz<>60 Or Texel(24576,2,1)<>7 Then Print "update60",failure
BootLua "t={x=4} function t:move(a) self.x+=a end t:move(3) assert(t.x==7) poke(0x6000,0x2f) flip() cls(9)"
RunTick
If failure<>"" Or Texel(24576,0,0)<>15 Or Texel(24576,1,0)<>2 Then Print "flip",failure
RunTick
If failure<>"" Or Texel(24576,0,1)<>9 Then Print "resume",failure
BootLua "function a(v) return function(w) return v+w end end assert(a(7)(9)==16) assert(32767+1==-32768)"
RunTick
If failure<>"" Then Print failure
BootLua "sset(8,0,7) mset(0,0,1) fset(1,2,true) pal(7,10) map(0,0,6,9,1,1,4) assert(pget(6,9)==10)"
RunTick
If failure<>"" Then Print failure
BootLua "function passthrough(...) assert(select('#',...)==3) return ... end a,b,c=passthrough(3,4,5) assert(b==4 and c==5)"
RunTick
If failure<>"" Then Print "varargs",failure
BootLua "p={x=6} q=setmetatable({},{__index=p}) assert(q.x==6) rawset(q,'x',9) assert(q.x==9 and p.x==6)"
RunTick
If failure<>"" Then Print "inheritance",failure
BootLua "function _draw("
If failure="" Then Print "bad syntax"
BootLua "while true do end"
RunTick
If InStr(failure,"budget")=0 Then Print "infinite loop",failure
BootLua "cls(8)"
RunTick
If failure<>"" Or Texel(24576,3,3)<>8 Then Print "recovery"
If ReadCartridge("bad.p8","__lua__" & Chr(10) & "cls(9)" & Chr(10) & "__gfx__" & Chr(10) & "zz") Then Print "bad graphics"
If ReadCartridge("bad.rom","rom") Then Print "short ROM"
If ReadCartridge("bad.p8.png",Chr(137)&"PNG") Then Print "short PNG"
`)
}

// Encode a known PXA literal run, then a short overlapping back-reference.
func picoPXA() []byte {
	buf := make([]byte, 8)
	copy(buf, "\x00pxa")
	n := 64
	emit := func(v, bits int) {
		for i := 0; i < bits; i++ {
			if n%8 == 0 {
				buf = append(buf, 0)
			}
			buf[n/8] |= byte(v>>i&1) << uint(n%8)
			n++
		}
	}
	emit(2, 13)
	for _, c := range []byte("cls(11) --a\x00") {
		emit(int(c), 8)
	}
	emit(6, 3)
	emit(0, 5)
	emit(0, 3)
	binary.BigEndian.PutUint16(buf[4:], uint16(len("cls(11) --aaaa")))
	binary.BigEndian.PutUint16(buf[6:], uint16(len(buf)))
	return buf
}

// Construct a synthetic RGBA cover with two IDAT chunks. No emulator or
// third-party ROM is needed. The low bits encode the bank and the guest.
func picoCover(t *testing.T, rom []byte) []byte {
	t.Helper()
	var output, stream bytes.Buffer
	output.WriteString("\x89PNG\r\n\x1a\n")
	chunk := func(kind string, b []byte) {
		output.Write(binary.BigEndian.AppendUint32(nil, uint32(len(b))))
		output.WriteString(kind)
		output.Write(b)
		output.Write(binary.BigEndian.AppendUint32(nil, crc32.ChecksumIEEE(append([]byte(kind), b...))))
	}
	chunk("IHDR", []byte{0, 0, 0, 160, 0, 0, 0, 205, 8, 6, 0, 0, 0})
	w := zlib.NewWriter(&stream)
	for y := 0; y < 205; y++ {
		row := make([]byte, 641)
		for x := 0; x < 160; x++ {
			v := rom[y*160+x]
			copy(row[1+x*4:], []byte{32 | v>>4&3, 64 | v>>2&3, 128 | v&3, 252 | v>>6})
		}
		if y%2 == 1 {
			row[0] = 1
			for i := 640; i > 4; i-- {
				row[i] -= row[i-4]
			}
		}
		if _, err := w.Write(row); err != nil {
			t.Fatal(err)
		}
	}
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}
	chunk("IDAT", stream.Bytes()[:13])
	chunk("IDAT", stream.Bytes()[13:])
	chunk("IEND", nil)
	return output.Bytes()
}

func TestPicoBinary(t *testing.T) {
	rom := make([]byte, 32800)
	rom[0] = 0xed
	copy(rom[0x4300:], "cls(12)")
	p := picoHarness + imageLiteral(rom[:32768]) + `If Not ReadCartridge("flat.rom",fixture) Or sourceCode<>"cls(12)" Then Print "raw",failure
`
	copy(rom[0x4300:], picoPXA())
	p += imageLiteral(picoCover(t, rom)) + `If Not ReadCartridge("cover.p8.png",fixture) Then Print "png",failure
If sourceCode<>"cls(11) --aaaa" Or rom(0)<>237 Then Print "pxa",sourceCode
BootLua sourceCode
RunTick
If failure<>"" Or Texel(24576,1,1)<>11 Then Print "boot",failure
`
	p += imageLiteral([]byte{':', 'c', ':', 0, 0, 6, 0, 0, 13, 14, 15, 60, 19, 0, 0}) + `If ReadCode(fixture)<>"abcabc" Then Print "legacy",failure
`
	runMediaProbe(t, "pico8", p)
}
