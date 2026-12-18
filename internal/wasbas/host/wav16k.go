package host

import (
	"encoding/binary"
	"math"
)

// maxWAVSeconds is the longest sound that gets 16 kHz PCM.
const maxWAVSeconds = 120

// WAV16k decodes a RIFF/WAVE file to mono float32 PCM at 16 kHz (plan C6). It
// returns false for anything that is not a usable PCM or float32 WAVE of at
// most 120 seconds.
func WAV16k(b []byte) ([]float32, bool) {
	if len(b) < 12 || string(b[0:4]) != "RIFF" || string(b[8:12]) != "WAVE" {
		return nil, false
	}
	var fmtc, data []byte
	haveFmt, haveData := false, false
	for p := 12; p+8 <= len(b) && !(haveFmt && haveData); {
		id := string(b[p : p+4])
		size := int64(binary.LittleEndian.Uint32(b[p+4 : p+8]))
		start := int64(p + 8)
		end := start + size
		if end > int64(len(b)) {
			end = int64(len(b))
		}
		switch {
		case id == "fmt " && !haveFmt:
			fmtc, haveFmt = b[start:end], true
		case id == "data" && !haveData:
			data, haveData = b[start:end], true
		}
		p = int(start + size + size&1)
		if start+size+size&1 > int64(len(b)) {
			break
		}
	}
	if !haveFmt || !haveData || len(fmtc) < 16 {
		return nil, false
	}
	tag := binary.LittleEndian.Uint16(fmtc[0:2])
	channels := int(binary.LittleEndian.Uint16(fmtc[2:4]))
	rate := int64(binary.LittleEndian.Uint32(fmtc[4:8]))
	bits := int(binary.LittleEndian.Uint16(fmtc[14:16]))
	if tag == 0xFFFE {
		if len(fmtc) < 26 {
			return nil, false
		}
		tag = binary.LittleEndian.Uint16(fmtc[24:26])
	}
	if channels < 1 || channels > 8 || rate < 1000 || rate > 192000 {
		return nil, false
	}
	switch {
	case tag == 1 && (bits == 8 || bits == 16 || bits == 24 || bits == 32):
	case tag == 3 && bits == 32:
	default:
		return nil, false
	}
	width := bits / 8
	block := channels * width
	frames := int64(len(data) / block)
	if frames > maxWAVSeconds*rate {
		return nil, false
	}
	// One mono frame at a time: only the 16 kHz result is allocated (at most
	// 120 s), never the source-rate mix.
	monoAt := func(i int64) float64 {
		var sum float64
		for c := 0; c < channels; c++ {
			o := (int(i)*channels + c) * width
			sum += wavSample(tag, bits, data[o:o+width])
		}
		return sum / float64(channels)
	}
	if rate == 16000 {
		out := make([]float32, frames)
		for i := range out {
			out[i] = float32(monoAt(int64(i)))
		}
		return out, true
	}
	nOut := frames * 16000 / rate
	out := make([]float32, nOut)
	for i := int64(0); i < nOut; i++ {
		pos := float64(i*rate) / 16000
		j := int64(math.Floor(pos))
		f := pos - float64(j)
		a := monoAt(j)
		k := j + 1
		if k > frames-1 {
			k = frames - 1
		}
		out[i] = float32(a + (monoAt(k)-a)*f)
	}
	return out, true
}

func wavSample(tag uint16, bits int, p []byte) float64 {
	switch {
	case tag == 3:
		return float64(math.Float32frombits(binary.LittleEndian.Uint32(p)))
	case bits == 8:
		return (float64(p[0]) - 128) / 128
	case bits == 16:
		return float64(int16(binary.LittleEndian.Uint16(p))) / 32768
	case bits == 24:
		v := int32(uint32(p[0])<<8|uint32(p[1])<<16|uint32(p[2])<<24) >> 8
		return float64(v) / 8388608
	default:
		return float64(int32(binary.LittleEndian.Uint32(p))) / 2147483648
	}
}
