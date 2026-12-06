package forma

import (
	"bytes"
	"encoding/binary"
	"math"
	"testing"
)

func TestMillimeterSTL(t *testing.T) {
	source := make([]byte, 84+2*50)
	binary.LittleEndian.PutUint32(source[80:], 2)
	for i := 84; i < len(source); i += 50 {
		for off := 0; off < 48; off += 4 {
			binary.LittleEndian.PutUint32(source[i+off:], math.Float32bits(-1.5))
		}
		source[i+48] = 7
	}
	original := bytes.Clone(source)
	for unit, want := range map[string]float32{"m": -1500, "cm": -15, "mm": -1.5} {
		data, err := MillimeterSTL(source, unit)
		if err != nil || !bytes.Equal(original, source) || !bytes.Equal(data[:84], source[:84]) {
			t.Fatalf("conversion %s: %v", unit, err)
		}
		for i := 84; i < len(data); i += 50 {
			if !bytes.Equal(data[i:i+12], source[i:i+12]) || !bytes.Equal(data[i+48:i+50], source[i+48:i+50]) {
				t.Fatal("normal or attribute changed")
			}
			for off := 12; off < 48; off += 4 {
				if math.Float32frombits(binary.LittleEndian.Uint32(data[i+off:])) != want {
					t.Fatalf("bad %s vertex", unit)
				}
			}
		}
	}
	if _, err := MillimeterSTL(source, "unknown"); err == nil {
		t.Fatal("unknown unit")
	}
	if _, err := MillimeterSTL(source[:len(source)-1], "cm"); err == nil {
		t.Fatal("truncated facet")
	}
	binary.LittleEndian.PutUint32(source[96:], math.Float32bits(math.MaxFloat32))
	if _, err := MillimeterSTL(source, "m"); err == nil {
		t.Fatal("scaled vertex overflow")
	}
}
