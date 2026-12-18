package host

import (
	"encoding/hex"
	"testing"
)

func TestWAV16kVectors(t *testing.T) {
	v := loadMediaVectors(t)
	good, bad := 0, 0
	for _, wv := range v.WAV {
		raw, err := hex.DecodeString(wv.Hex)
		if err != nil {
			t.Fatal(err)
		}
		got, ok := WAV16k(raw)
		if wv.PCM == nil {
			bad++
			if ok {
				t.Fatalf("%s: bad input accepted", wv.Name)
			}
			continue
		}
		good++
		if !ok || len(got) != len(wv.PCM) {
			t.Fatalf("%s: ok=%v len=%d want %d", wv.Name, ok, len(got), len(wv.PCM))
		}
		for i := range got {
			if got[i] != float32(wv.PCM[i]) {
				t.Fatalf("%s[%d]: %v vs %v", wv.Name, i, got[i], wv.PCM[i])
			}
		}
	}
	if good < 5 || bad < 3 {
		t.Fatalf("vector coverage: %d good, %d bad", good, bad)
	}
}

func TestWAV16kLimits(t *testing.T) {
	hdr := func(rate uint32, dataLen int) []byte {
		b := []byte("RIFF\x00\x00\x00\x00WAVEfmt \x10\x00\x00\x00\x01\x00\x01\x00")
		b = append(b, byte(rate), byte(rate>>8), byte(rate>>16), byte(rate>>24))
		b = append(b, 0, 0, 0, 0, 2, 0, 16, 0)
		b = append(b, "data"...)
		b = append(b, byte(dataLen), byte(dataLen>>8), byte(dataLen>>16), byte(dataLen>>24))
		return append(b, make([]byte, dataLen)...)
	}
	if out, ok := WAV16k(hdr(16000, 2*16000*120)); !ok || len(out) != 16000*120 {
		t.Fatal("120 seconds rejected")
	}
	if _, ok := WAV16k(hdr(16000, 2*(16000*120+1))); ok {
		t.Fatal("over 120 seconds accepted")
	}
	if _, ok := WAV16k(hdr(999, 4)); ok {
		t.Fatal("rate 999 accepted")
	}
	if _, ok := WAV16k(nil); ok {
		t.Fatal("nil accepted")
	}
}
