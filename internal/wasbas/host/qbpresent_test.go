package host

import (
	"fmt"
	"testing"
)

// fnvRef is FNV-1a 64 written out by hand (P4c Part 0 section 8.4), the
// oracle for QBPresent, which uses hash/fnv.
func fnvRef(b []byte) string {
	h := uint64(0xcbf29ce484222325)
	for _, c := range b {
		h ^= uint64(c)
		h *= 0x100000001b3
	}
	return fmt.Sprintf("%016x", h)
}

// TestQBPresent presents a fixed 2x2 frame and checks the hash, the kept
// bytes, the refused frames and the hide of SCREEN 0 (P4c Part 0 sections 8.3
// and 8.4).
func TestQBPresent(t *testing.T) {
	if got := fnvRef([]byte("a")); got != "af63dc4c8601ec8c" {
		t.Fatalf("fnvRef(a) = %s, want the FNV-1a 64 test vector af63dc4c8601ec8c", got)
	}
	md := NewMedia(0, nil, nil)
	if md.PixelHash() != "" {
		t.Fatal("PixelHash before the first present")
	}
	pix := []uint16{1, 15, 0x1ff, 4}
	pal := make([]uint16, qbPalUnits)
	stream := []byte{2, 0, 2, 0, 1, 15, 0xff, 4}
	for i := range pal {
		pal[i] = uint16(i % 251)
		stream = append(stream, byte(i%251))
	}
	if err := md.QBPresent(pix, 2, 2, pal); err != nil {
		t.Fatal(err)
	}
	want := fnvRef(stream)
	if got := md.PixelHash(); got != want {
		t.Errorf("PixelHash = %s, want %s", got, want)
	}
	if f := md.QBFrame(); f.W != 2 || f.H != 2 || string(f.Pix) != "\x01\x0f\xff\x04" || len(f.Pal) != qbPalUnits || f.Pal[767] != byte(767%251) {
		t.Errorf("QBFrame = %dx%d, pix %v, %d palette bytes", f.W, f.H, f.Pix, len(f.Pal))
	}
	for _, bad := range []struct {
		pix, pal int
		w, h     int32
	}{{3, qbPalUnits, 2, 2}, {4, qbPalUnits - 1, 2, 2}, {0, qbPalUnits, 2, 0}, {2049, qbPalUnits, 2049, 1}} {
		if err := md.QBPresent(make([]uint16, bad.pix), bad.w, bad.h, make([]uint16, bad.pal)); err == nil {
			t.Errorf("QBPresent(%d units, %dx%d, %d palette units) = nil, want an error", bad.pix, bad.w, bad.h, bad.pal)
		}
	}
	if md.PixelHash() != want {
		t.Error("a refused frame changed the hash")
	}
	if err := md.QBPresent(nil, 0, 0, nil); err != nil || md.PixelHash() != "" || md.QBFrame().W != 0 {
		t.Errorf("hide: err %v, hash %q, W %d", err, md.PixelHash(), md.QBFrame().W)
	}
}
