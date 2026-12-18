package host

import (
	"encoding/json"
	"math"
	"os"
	"path/filepath"
	"testing"
)

type mediaVectors struct {
	Blobs []struct {
		Kind   string    `json:"kind"`
		W      int       `json:"w"`
		H      int       `json:"h"`
		Lb     int       `json:"lb"`
		Values []float64 `json:"values"`
		Units  []uint16  `json:"units"`
	} `json:"blobs"`
	WAV []struct {
		Name string    `json:"name"`
		Hex  string    `json:"hex"`
		PCM  []float64 `json:"pcm"`
	} `json:"wav"`
}

func loadMediaVectors(t *testing.T) mediaVectors {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join("..", "testdata", "media", "vectors.json"))
	if err != nil {
		t.Fatal(err)
	}
	var v mediaVectors
	if err := json.Unmarshal(raw, &v); err != nil {
		t.Fatal(err)
	}
	return v
}

func unitsEqual(a, b []uint16) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}

func TestBlobVectors(t *testing.T) {
	v := loadMediaVectors(t)
	if len(v.Blobs) < 3 {
		t.Fatalf("expected 3 blob vectors, got %d", len(v.Blobs))
	}
	for _, bv := range v.Blobs {
		switch bv.Kind {
		case "pixels":
			pix := make([]int32, len(bv.Values))
			for i, x := range bv.Values {
				pix[i] = int32(x)
			}
			if got := PixelsBlob(bv.W, bv.H, pix); !unitsEqual(got, bv.Units) {
				t.Fatalf("PixelsBlob units differ: %v vs %v", got, bv.Units)
			}
			w, h, back, ok := ReadPixels(bv.Units, -1, -1)
			if !ok || w != bv.W || h != bv.H || len(back) != len(pix) {
				t.Fatalf("ReadPixels failed: %d %d %v", w, h, ok)
			}
			for i := range pix {
				if back[i] != pix[i] {
					t.Fatalf("pixel %d: %d vs %d", i, back[i], pix[i])
				}
			}
			if BlobCount(bv.Units) != len(pix) {
				t.Fatalf("BlobCount pixels = %d", BlobCount(bv.Units))
			}
			if _, _, _, ok := ReadPixels(bv.Units[:len(bv.Units)-1], -1, -1); ok {
				t.Fatal("truncated pixels accepted")
			}
			if BlobCount(bv.Units[:len(bv.Units)-1]) != -1 {
				t.Fatal("BlobCount accepted truncated pixels")
			}
		case "samples":
			s := make([]float32, len(bv.Values))
			for i, x := range bv.Values {
				s[i] = float32(x)
			}
			if got := SamplesBlob(s); !unitsEqual(got, bv.Units) {
				t.Fatalf("SamplesBlob units differ: %v vs %v", got, bv.Units)
			}
			if BlobCount(bv.Units) != len(s) {
				t.Fatalf("BlobCount samples = %d", BlobCount(bv.Units))
			}
			if _, _, _, ok := ReadPixels(bv.Units, -1, -1); ok {
				t.Fatal("rank-1 blob accepted as pixels")
			}
			if BlobCount(bv.Units[:len(bv.Units)-1]) != -1 {
				t.Fatal("BlobCount accepted truncated samples")
			}
		case "points":
			xy, ok := ReadPoints(bv.Units, -1)
			if !ok || len(xy) != len(bv.Values) {
				t.Fatalf("ReadPoints failed: %v %v", xy, ok)
			}
			for i := range xy {
				if xy[i] != bv.Values[i] {
					t.Fatalf("point value %d: %v vs %v", i, xy[i], bv.Values[i])
				}
			}
			if BlobCount(bv.Units) != len(xy)/2 {
				t.Fatalf("BlobCount points = %d", BlobCount(bv.Units))
			}
			if _, ok := ReadPoints(bv.Units[:len(bv.Units)-1], -1); ok {
				t.Fatal("truncated points accepted")
			}
			if _, ok := ReadPoints(PixelsBlob(1, 1, []int32{0}), -1); ok {
				t.Fatal("pixels blob accepted as points")
			}
		default:
			t.Fatalf("unknown vector kind %q", bv.Kind)
		}
	}
}

func TestBlobRejectsHeaders(t *testing.T) {
	// Negative length, nonzero lower bound, and an oversized count.
	neg := PixelsBlob(1, 1, []int32{0})
	neg[4], neg[5] = 0xFFFF, 0xFFFF
	if _, _, _, ok := ReadPixels(neg, -1, -1); ok {
		t.Fatal("negative height accepted")
	}
	lb := PixelsBlob(1, 1, []int32{0})
	lb[2] = 1
	if _, _, _, ok := ReadPixels(lb, -1, -1); ok {
		t.Fatal("nonzero lower bound accepted")
	}
	huge := PixelsBlob(1, 1, []int32{0})
	huge[4], huge[5] = 0xFFFF, 0x7FFF
	if _, _, _, ok := ReadPixels(huge, -1, -1); ok {
		t.Fatal("oversized pixels accepted")
	}
	pts := []uint16{1, 0, 0, 0, 0xFFFF, 0x7FFF}
	if _, ok := ReadPoints(pts, -1); ok {
		t.Fatal("oversized points accepted")
	}
	if BlobCount(nil) != -1 || BlobCount(pts) != -1 {
		t.Fatal("BlobCount accepted a bad blob")
	}
	if _, _, pix, ok := ReadPixels(PixelsBlob(0, 0, nil), -1, -1); !ok || len(pix) != 0 {
		t.Fatal("empty pixels rejected")
	}
	if got := SamplesBlob(nil); len(got) != 6 || BlobCount(got) != 0 {
		t.Fatal("empty samples blob wrong")
	}
	if got := math.Float32bits(1); got != 0x3F800000 {
		t.Fatal("float bits")
	}
}

func TestBlobReadersBoundBeforeAllocating(t *testing.T) {
	px := PixelsBlob(2, 3, make([]int32, 6))
	if _, _, _, ok := ReadPixels(px, 2, 3); !ok {
		t.Fatal("ReadPixels rejected the wanted size")
	}
	if _, _, _, ok := ReadPixels(px, 3, 2); ok {
		t.Fatal("ReadPixels accepted another size")
	}
	pts := make([]uint16, 0, 6+8*5)
	pts = putI32(pts, 1)
	pts = putI32(pts, 0)
	pts = putI32(pts, 5)
	pts = append(pts, make([]uint16, 8*5)...)
	if _, ok := ReadPoints(pts, 5); !ok {
		t.Fatal("ReadPoints rejected the limit")
	}
	if _, ok := ReadPoints(pts, 4); ok {
		t.Fatal("ReadPoints accepted more than the limit")
	}
	if BlobCount(px) != 6 {
		t.Fatalf("BlobCount pixels = %d", BlobCount(px))
	}
}
