package server

import (
	"fmt"
	"strings"

	"aurago/internal/cydcreator"
)

// The firmware's screen is the coordinate system exposed to the browser. Each
// logical pixel selects one RGB565 word in esp32sim's panel. The origin
// and the two strides are measured in pixels, independently of byte order.
type cydPanel struct {
	width, height       int
	rawWidth, rawHeight int
	origin, dx, dy      int
	reverseTouch        bool
}

// Use the running build's board_begin announcement, even during calibration.
// A project may have changed since that build. UART is untrusted: it can only
// choose a supported transform, never supply a buffer size or change the board.
func cydPanelFromBoot(b cydcreator.Board, line string) *cydPanel {
	_, report, ok := strings.Cut(line, "][I] board ")
	if !ok {
		return nil
	}
	d := b.Display
	pw, ph := d.Width, d.Height
	if d.OffsetRotation&1 != 0 {
		pw, ph = ph, pw
	}
	for rot := 0; rot < 4; rot++ {
		w, h := d.Width, d.Height
		if rot&1 != 0 {
			if d.Driver == "NV3041A" {
				continue
			}
			w, h = h, w
		}
		if report == fmt.Sprintf("%s: %dx%d rotation %d, panel %dx%d", b.ID, w, h, rot, pw, ph) {
			return newCYDPanel(d, rot)
		}
	}
	return nil
}

func newCYDPanel(d cydcreator.BoardDisplay, rot int) *cydPanel {
	w, h := d.Width, d.Height
	p := &cydPanel{width: w, height: h, rawWidth: w, rawHeight: h, dx: 1, dy: w}
	switch rot {
	case 2:
		p.origin, p.dx, p.dy = w*h-1, -1, -w
	case 1, 3:
		p.width, p.height = h, w
		if d.Bus == "rgb" {
			// The DMA framebuffer stays in the glass's native orientation.
			if rot == 1 {
				p.origin, p.dx, p.dy = w-1, w, -1
			} else {
				p.origin, p.dx, p.dy = (h-1)*w, -w, 1
			}
		} else {
			// esp32sim already exchanges the axes on SPI via MADCTL.
			// In portrait its offset-1 panels mirror touch on the opposite
			// axis to the pixels. The original CYD (offset 5) mirrors both alike.
			p.rawWidth, p.rawHeight = h, w
			p.reverseTouch = d.OffsetRotation == 1
			if rot == 1 {
				p.origin, p.dx, p.dy = h-1, -1, h
			} else {
				p.origin, p.dx, p.dy = (w-1)*h, 1, -h
			}
		}
	}
	return p
}

func (p *cydPanel) touch(e cydcreator.SimulatorInput) (cydcreator.SimulatorInput, bool) {
	if p == nil || e.X < 0 || e.Y < 0 || e.X >= p.width || e.Y >= p.height {
		return cydcreator.SimulatorInput{}, false
	}
	i := p.origin + e.X*p.dx + e.Y*p.dy
	if p.reverseTouch {
		i = p.width*p.height - 1 - i
	}
	e.X, e.Y = i%p.rawWidth, i/p.rawWidth
	return e, true
}

func (p *cydPanel) frame(e *cydcreator.SimulatorEvent) bool {
	// Before MADCTL is set, SPI controllers can still emit a reset-size frame.
	if p == nil || e.Width != p.rawWidth || e.Height != p.rawHeight || len(e.Pixels) != p.width*p.height*2 {
		return false
	}
	if p.dx == 1 && p.dy == p.width {
		return true
	}
	src := e.Pixels
	dst := make([]byte, len(src))
	out := 0
	for y := 0; y < p.height; y++ {
		i := p.origin + y*p.dy
		for x := 0; x < p.width; x++ {
			dst[out], dst[out+1] = src[i*2], src[i*2+1]
			out += 2
			i += p.dx
		}
	}
	e.Width, e.Height, e.Pixels = p.width, p.height, dst
	return true
}
