package host

import (
	"fmt"
	"hash/fnv"
)

// qbPalUnits is the palette length of a QB present: R, G, B for 256 entries
// (P4c Part 0 section 8.4).
const qbPalUnits = 768

// QBFrame is a QB screen frame as qb_present showed it (P4c Part 0 section
// 8.3): W x H palette indexes row by row in Pix and the 768 palette bytes R, G,
// B in Pal. W is 0 when no QB screen is shown.
type QBFrame struct {
	W, H int
	Pix  []byte
	Pal  []byte
}

// qbState is the QB screen part of Media: the last frame and its hash.
type qbState struct {
	frame QBFrame
	hash  string
}

// QBPresent is wb_gfx.qb_present (P4c Part 0 section 8.3). w == 0 hides the QB
// screen and forgets the frame and its hash. Otherwise 1 <= w, h <= 2048,
// len(pix) == w*h and len(pal) == 768 must hold, else it returns an error (a
// bug in qbscreen.bas) and keeps the old frame. It keeps the low byte of every
// unit and the FNV-1a 64 hash of section 8.4: w and h as 2 bytes
// little-endian each, then the pixel bytes, then the palette bytes.
func (md *Media) QBPresent(pix []uint16, w, h int32, pal []uint16) error {
	if w == 0 {
		md.qb = qbState{}
		return nil
	}
	if w < 1 || h < 1 || w > maxScreenSide || h > maxScreenSide || len(pix) != int(w)*int(h) || len(pal) != qbPalUnits {
		return fmt.Errorf("qb_present: bad frame %dx%d with %d pixels and %d palette units", w, h, len(pix), len(pal))
	}
	n := len(pix)
	stream := make([]byte, 4+n+qbPalUnits)
	stream[0], stream[1], stream[2], stream[3] = byte(w), byte(w>>8), byte(h), byte(h>>8)
	for i, u := range pix {
		stream[4+i] = byte(u)
	}
	for i, u := range pal {
		stream[4+n+i] = byte(u)
	}
	sum := fnv.New64a()
	sum.Write(stream)
	md.qb = qbState{
		frame: QBFrame{W: int(w), H: int(h), Pix: stream[4 : 4+n : 4+n], Pal: stream[4+n:]},
		hash:  fmt.Sprintf("%016x", sum.Sum64()),
	}
	return nil
}

// PixelHash returns the hash of the last present as 16 lowercase hex digits,
// or "" before the first present and after a hide.
func (md *Media) PixelHash() string { return md.qb.hash }

// QBFrame returns the last presented frame; W is 0 when no QB screen is shown.
// Its slices are never written again.
func (md *Media) QBFrame() QBFrame { return md.qb.frame }
