package host

import (
	"bytes"
	"image"
	"image/color"
	"image/png"
	"strings"
	"testing"
)

func TestValidAssetPath(t *testing.T) {
	good := []string{"assets/dot.png", "assets/sprites/Hero 1.png", "assets/sfx/blip-2.wav", "assets/" + strings.Repeat("a", 233)}
	bad := []string{"x.png", "assets/", "assets/../secret.png", "assets/.hidden", "assets/a\x5cb.png", "assets/" + strings.Repeat("a", 234)}
	for _, p := range good {
		if !ValidAssetPath(p) {
			t.Errorf("ValidAssetPath(%q) = false, want true", p)
		}
	}
	for _, p := range bad {
		if ValidAssetPath(p) {
			t.Errorf("ValidAssetPath(%q) = true, want false", p)
		}
	}
}

func TestKeyCode(t *testing.T) {
	if len(Keys) != 80 {
		t.Fatalf("%d keys, want 80", len(Keys))
	}
	if c, ok := KeyCode("right"); !ok || c != 205 {
		t.Errorf("KeyCode(right) = %d, %v", c, ok)
	}
	if c, ok := KeyCode("ESCAPE"); !ok || c != 1 {
		t.Errorf("KeyCode(ESCAPE) = %d, %v", c, ok)
	}
	if _, ok := KeyCode("nokey"); ok {
		t.Error("KeyCode must reject an unknown name")
	}
}

func TestFrameAdvance(t *testing.T) {
	m := NewMachine(MachineOptions{StartMs: 1000, MaxFrames: 3})
	md := m.Media
	if md.DeltaTime() != 1.0/60 || md.Millisecs() != 0 {
		t.Fatalf("start: dt %v millisecs %d", md.DeltaTime(), md.Millisecs())
	}
	for i := 1; i <= 3; i++ {
		if md.Flip() {
			t.Fatalf("Flip %d stopped at the limit", i)
		}
	}
	if md.Frames() != 3 || m.ClockMs != 1050 || md.Millisecs() != 50 {
		t.Fatalf("after 3 Flips: frames %d clock %d millisecs %d", md.Frames(), m.ClockMs, md.Millisecs())
	}
	if !md.Flip() || md.Frames() != 3 || m.ClockMs != 1050 {
		t.Fatalf("Flip 4 must stop at the limit and change nothing: frames %d clock %d", md.Frames(), m.ClockMs)
	}
}

func TestFixedStep(t *testing.T) {
	md := NewMedia(0, nil, nil)
	if _, rc := md.FixedStep(0); rc != 5 {
		t.Fatalf("FixedStep(0) error %d, want 5", rc)
	}
	if ok, rc := md.FixedStep(1.0 / 60); ok != 0 || rc != 0 {
		t.Fatalf("before the first Flip: %d, %d", ok, rc)
	}
	md.Flip()
	first, _ := md.FixedStep(1.0 / 60)
	second, _ := md.FixedStep(1.0 / 60)
	if first != -1 || second != 0 {
		t.Fatalf("after one Flip: %d then %d, want -1 then 0", first, second)
	}
}

func TestPixelsBinaryAlpha(t *testing.T) {
	src := image.NewNRGBA(image.Rect(0, 0, 2, 1))
	src.SetNRGBA(0, 0, color.NRGBA{R: 200, G: 100, B: 50, A: 127})
	src.SetNRGBA(1, 0, color.NRGBA{R: 10, G: 20, B: 30, A: 128})
	var buf bytes.Buffer
	if err := png.Encode(&buf, src); err != nil {
		t.Fatal(err)
	}
	md := NewMedia(0, nil, func(p string) ([]byte, bool) { return buf.Bytes(), p == "assets/two.png" })
	img, rc := md.LoadImage("assets/two.png")
	if rc != 0 || img != 1 {
		t.Fatalf("LoadImage = %d, %d", img, rc)
	}
	a, _ := md.GetPixel(img, 0, 0)
	b, _ := md.GetPixel(img, 1, 0)
	if a != -1 || b != 0x0A141E {
		t.Fatalf("loaded pixels = %d, %#x; want -1 and 0xa141e", a, b)
	}
	c, rc := md.CreateImage(3, 3)
	if rc != 0 || c != 2 {
		t.Fatalf("CreateImage = %d, %d", c, rc)
	}
	if p, _ := md.GetPixel(c, 1, 1); p != -1 {
		t.Fatalf("untouched pixel = %d, want -1", p)
	}
	md.SetPixel(c, 1, 1, 0x7F123456)
	md.SetPixel(c, 2, 2, 0x00FF00)
	md.SetPixel(c, 2, 2, -5)
	md.SetPixel(c, 3, 0, 0xFFFFFF)
	p1, _ := md.GetPixel(c, 1, 1)
	p2, _ := md.GetPixel(c, 2, 2)
	p3, _ := md.GetPixel(c, 3, 0)
	if p1 != 0x123456 || p2 != -1 || p3 != -1 {
		t.Fatalf("pixels = %#x, %d, %d; want 0x123456, -1, -1", p1, p2, p3)
	}
	if rc := md.SetPixel(9, 0, 0, 1); rc != 5 {
		t.Fatalf("SetPixel on handle 9 = %d, want 5", rc)
	}
}
