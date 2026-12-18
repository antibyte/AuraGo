package host

import "testing"

// The longest sound a speech job takes is exactly 120 s at 16 kHz.
func TestSoundPCMTakesExactly120Seconds(t *testing.T) {
	wav := func(samples int) []byte {
		n := 2 * samples
		b := []byte("RIFF\x00\x00\x00\x00WAVEfmt \x10\x00\x00\x00\x01\x00\x01\x00\x80\x3e\x00\x00\x00\x7d\x00\x00\x02\x00\x10\x00data")
		b = append(b, byte(n), byte(n>>8), byte(n>>16), byte(n>>24))
		return append(b, make([]byte, n)...)
	}
	for _, c := range []struct {
		samples int
		rc      int32
	}{{maxSoundPCM, 0}, {maxSoundPCM + 1, 5}, {1, 0}, {0, 5}} {
		data := wav(c.samples)
		md := NewMedia(10, nil, func(string) ([]byte, bool) { return data, true })
		id, rc := md.LoadSound("assets/a.wav")
		if rc != 0 {
			t.Fatal(rc)
		}
		pcm, rc := md.SoundPCM(id)
		if rc != c.rc || (rc == 0 && len(pcm) != c.samples) {
			t.Errorf("%d samples: rc %d with %d samples, want rc %d", c.samples, rc, len(pcm), c.rc)
		}
	}
}

// S8: the prelude packs an image size as width * 4096 + height, so no image
// of any origin may have a side of 4096 or more.
func TestImageSideStaysBelowPackedSize(t *testing.T) {
	if maxImageSide >= 4096 || maxScreenSide >= 4096 || liveImageW >= 4096 || liveImageH >= 4096 {
		t.Fatalf("image sides %d %d %d %d break the packed size of ai.bas", maxImageSide, maxScreenSide, liveImageW, liveImageH)
	}
	md := NewMedia(10, nil, nil)
	if _, rc := md.CreateImage(maxImageSide, maxImageSide); rc != 0 {
		t.Fatalf("CreateImage at the limit: %d", rc)
	}
	if _, rc := md.CreateImage(maxImageSide+1, 1); rc != 5 {
		t.Fatalf("CreateImage over the limit: %d, want 5", rc)
	}
	live, _ := md.LiveImage()
	snap, _ := md.CamSnapshot()
	for _, id := range []int32{live, snap} {
		if img := md.liveImage(id); img == nil || img.w >= 4096 || img.h >= 4096 {
			t.Fatalf("camera image %d too large", id)
		}
	}
}
