package host

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

func TestDownscaleVectors(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join("..", "testdata", "media", "vectors.json"))
	if err != nil {
		t.Fatal(err)
	}
	var v struct {
		Downscale []struct {
			W, H, Max int
			Pix       []int32
			Want      struct {
				W, H int
				RGB  []int
			}
		} `json:"downscale"`
	}
	if err := json.Unmarshal(raw, &v); err != nil {
		t.Fatal(err)
	}
	if len(v.Downscale) != 6 {
		t.Fatalf("%d downscale vectors, want 6", len(v.Downscale))
	}
	for i, c := range v.Downscale {
		rgb, w, h := DownscaleRGB(c.W, c.H, c.Pix, c.Max)
		if w != c.Want.W || h != c.Want.H || len(rgb) != len(c.Want.RGB) {
			t.Fatalf("vector %d: size %dx%d (%d bytes), want %dx%d (%d)", i, w, h, len(rgb), c.Want.W, c.Want.H, len(c.Want.RGB))
		}
		for j, b := range rgb {
			if int(b) != c.Want.RGB[j] {
				t.Fatalf("vector %d byte %d: %d, want %d", i, j, b, c.Want.RGB[j])
			}
		}
	}
}

func TestDownscaleImageRGB(t *testing.T) {
	md := NewMedia(10, nil, nil)
	if _, _, _, _, _, rc := md.ImageRGB(99, 512); rc != 5 {
		t.Fatalf("unknown image: rc %d, want 5", rc)
	}
	id, rc := md.CreateImage(8, 4)
	if rc != 0 {
		t.Fatal(rc)
	}
	rgb, tw, th, w, h, rc := md.ImageRGB(id, 4)
	if rc != 0 || tw != 4 || th != 2 || w != 8 || h != 4 || len(rgb) != 24 {
		t.Fatalf("ImageRGB = %d bytes %dx%d from %dx%d rc %d", len(rgb), tw, th, w, h, rc)
	}
	if _, rc := md.SoundPCM(7); rc != 5 {
		t.Fatalf("unknown sound: rc %d, want 5", rc)
	}
}
