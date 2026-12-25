package server

import (
	"encoding/binary"
	"fmt"
	"testing"

	"aurago/internal/cydcreator"
)

func TestCYDSimulationDisplay(t *testing.T) {
	boards, err := cydcreator.Boards()
	if err != nil {
		t.Fatal(err)
	}
	for _, b := range boards {
		d := b.Display
		pw, ph := d.Width, d.Height
		if d.Bus == "spi" {
			pw, ph = ph, pw
		}
		for rot, orientation := range []string{"landscape", "portrait", "landscape_flipped", "portrait_flipped"} {
			t.Run(b.ID+"/"+orientation, func(t *testing.T) {
				w, h := b.ScreenSize(orientation)
				line := fmt.Sprintf("[     0.310][I] board %s: %dx%d rotation %d, panel %dx%d", b.ID, w, h, rot, pw, ph)
				p := cydPanelFromBoot(b, line)
				if d.Driver == "NV3041A" && rot%2 == 1 {
					if p != nil {
						t.Fatal("accepted unsupported portrait mode")
					}
					return
				}
				if p == nil {
					t.Fatalf("rejected %q", line)
				}
				rw, rh := w, h
				if d.Bus == "rgb" {
					rw, rh = d.Width, d.Height
				}
				// Raw indices of the logical TL, TR, BL, BR corners in the
				// pinned simulator. The touch layer can have its own mounting.
				pixels := [4]string{"0123", "1032", "3210", "2301"}[rot]
				touch := pixels
				if d.Bus == "rgb" {
					pixels = [4]string{"0123", "1302", "3210", "2031"}[rot]
					touch = pixels
				} else if d.OffsetRotation == 1 {
					touch = [4]string{"0123", "2301", "3210", "1032"}[rot]
				}
				corners := func(a, b int) [4][2]int {
					return [4][2]int{{0, 0}, {a - 1, 0}, {0, b - 1}, {a - 1, b - 1}}
				}
				raw, screen := corners(rw, rh), corners(w, h)
				data := make([]byte, 2*w*h)
				colors := [4]uint16{0xf800, 0x07e0, 0x001f, 0xffe0}
				for i, pt := range raw {
					binary.LittleEndian.PutUint16(data[2*(pt[1]*rw+pt[0]):], colors[i])
				}
				ev := cydcreator.SimulatorEvent{Type: "frame", Width: rw, Height: rh, Pixels: data}
				if !p.frame(&ev) || ev.Width != w || ev.Height != h || len(ev.Pixels) != len(data) {
					t.Fatalf("wrong frame %dx%d for %dx%d", ev.Width, ev.Height, w, h)
				}
				if rot == 0 && &ev.Pixels[0] != &data[0] {
					t.Fatal("copied an unrotated frame")
				}
				for i, pt := range screen {
					color := binary.LittleEndian.Uint16(ev.Pixels[2*(pt[1]*w+pt[0]):])
					if want := colors[pixels[i]-'0']; color != want {
						t.Fatalf("pixel %v = %04x, want %04x", pt, color, want)
					}
					for _, down := range []bool{true, false} {
						got, ok := p.touch(cydcreator.SimulatorInput{X: pt[0], Y: pt[1], Down: down})
						want := raw[touch[i]-'0']
						if !ok || got.X != want[0] || got.Y != want[1] || got.Down != down {
							t.Fatalf("touch %v = %+v, want %v down=%t", pt, got, want, down)
						}
					}
				}
				for _, pt := range [][2]int{{-1, 0}, {0, -1}, {w, 0}, {0, h}} {
					if _, ok := p.touch(cydcreator.SimulatorInput{X: pt[0], Y: pt[1]}); ok {
						t.Fatalf("out-of-bounds touch %v", pt)
					}
				}
			})
		}
	}
}

func TestCYDSimulationDisplayGuard(t *testing.T) {
	b, err := cydcreator.BoardByID("esp32-2432s028r")
	if err != nil {
		t.Fatal(err)
	}
	for _, report := range []string{
		"esp32-2432s024c: 240x320 rotation 1, panel 240x320",
		"esp32-2432s028r: 320x240 rotation 1, panel 240x320",
		"esp32-2432s028r: 240x320 rotation 1, panel 320x240",
		"esp32-2432s028r: 320x240 rotation 4, panel 240x320",
		"esp32-2432s028r: 320x240 rotation 0, panel 240x320 extra",
	} {
		if cydPanelFromBoot(b, "[  0.34][I] board "+report) != nil {
			t.Fatalf("accepted %q", report)
		}
	}
	var p *cydPanel
	e := cydcreator.SimulatorEvent{Width: 320, Height: 240, Pixels: make([]byte, 320*240*2)}
	if _, ok := p.touch(cydcreator.SimulatorInput{}); ok || p.frame(&e) {
		t.Fatal("accepted input or frame before the firmware selected a display")
	}
	p = newCYDPanel(b.Display, 1)
	if p.frame(&e) {
		t.Fatal("accepted a stale landscape frame during portrait initialization")
	}
	e.Width, e.Height, e.Pixels = 240, 320, e.Pixels[1:]
	if p.frame(&e) {
		t.Fatal("accepted truncated pixels")
	}
}
