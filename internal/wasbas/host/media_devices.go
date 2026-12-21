package host

// Headless stand-ins for the media rows 315-335 (plan C8): live camera image,
// pixels, polygons, sound samples and microphone samples. No device exists
// here, so the microphone gives silence and the camera never delivers a frame.

const (
	maxPolygonPoints = 4096
	maxMicSamples    = 16000
	maxSoundPCM      = 1920000 // 120 s at 16 kHz
	liveImageW       = 640
	liveImageH       = 480
)

// LiveImage returns the handle of the live camera image and creates it on the
// first call: 640x480, opaque black. With 1024 live images it gives 7.
func (md *Media) LiveImage() (int32, int32) {
	if md.liveImg != 0 {
		return md.liveImg, 0
	}
	id, rc := md.addImage(&mediaImage{w: liveImageW, h: liveImageH, fw: liveImageW, fh: liveImageH, pix: make([]int32, liveImageW*liveImageH)})
	if rc != 0 {
		return 0, rc
	}
	md.allocBytes += 4 * liveImageW * liveImageH
	md.liveImg = id
	return id, 0
}

// LiveSize returns the size of the live image, or 640x480 before it exists.
func (md *Media) LiveSize() (int32, int32) {
	if img := md.liveImage(md.liveImg); md.liveImg != 0 && img != nil {
		return int32(img.w), int32(img.h)
	}
	return liveImageW, liveImageH
}

// CamSnapshot returns a new image with a copy of the live image; 7 at the
// image limit.
func (md *Media) CamSnapshot() (int32, int32) {
	live, rc := md.LiveImage()
	if rc != 0 {
		return 0, rc
	}
	src := md.images[live]
	cp := &mediaImage{w: src.w, h: src.h, fw: src.w, fh: src.h, pix: append([]int32(nil), src.pix...)}
	id, rc := md.addImage(cp)
	if rc != 0 {
		return 0, rc
	}
	md.allocBytes += 4 * int64(len(cp.pix))
	return id, 0
}

// ImagePixels returns all pixels of an image as a pixels blob (-1 for a
// transparent pixel); an invalid handle gives 5.
func (md *Media) ImagePixels(h int32) ([]uint16, int32) {
	img := md.liveImage(h)
	if img == nil {
		return nil, 5
	}
	pix := img.pix
	if pix == nil {
		pix = make([]int32, img.w*img.h)
		for i := range pix {
			pix[i] = -1
		}
	}
	return PixelsBlob(img.w, img.h, pix), 0
}

// SetImagePixels replaces all pixels of an image from a pixels blob: a
// negative value becomes transparent, any other is v And &HFFFFFF. An invalid
// handle, a malformed blob or a size other than the image gives 5.
func (md *Media) SetImagePixels(h int32, u []uint16) int32 {
	img := md.liveImage(h)
	if img == nil {
		return 5
	}
	_, _, pix, ok := ReadPixels(u, img.w, img.h)
	if !ok {
		return 5
	}
	if img.pix == nil {
		img.pix = make([]int32, img.w*img.h)
		md.allocBytes += 4 * int64(len(img.pix))
	}
	for i, v := range pix {
		if v < 0 {
			v = -1
		} else {
			v &= 0xFFFFFF
		}
		img.pix[i] = v
	}
	return 0
}

// Polygon validates a points blob (5 when malformed or above 4096 points) and
// opens the screen, even then, like Triangle. Fewer than 3 points draw nothing.
func (md *Media) Polygon(u []uint16) int32 {
	md.open = true
	_, ok := ReadPoints(u, maxPolygonPoints)
	if !ok {
		return 5
	}
	return 0
}

// DrawImageRect draws a whole image scaled into a rectangle. It opens the
// screen, even when the handle is invalid (5); a width or height of 0 or less
// draws nothing.
func (md *Media) DrawImageRect(h int32, w, hh float64) int32 {
	md.open = true
	if md.liveImage(h) == nil {
		return 5
	}
	return 0
}

// soundPCM returns the 16 kHz samples of a synthesized sound (AddPCMSound) or
// of a file sound. A bad handle, a generated sound or a file that has no PCM
// gives 5.
func (md *Media) soundPCM(h int32) ([]float32, int32) {
	if pcm, ok := md.pcmSounds[h]; ok && md.sounds[h] {
		return pcm, 0
	}
	path, ok := md.soundPaths[h]
	if !ok || !md.sounds[h] {
		return nil, 5
	}
	data, ok := md.asset(path)
	if !ok {
		return nil, 5
	}
	pcm, ok := WAV16k(data)
	if !ok {
		return nil, 5
	}
	return pcm, 0
}

// SoundSamples returns the 16 kHz samples of a file sound as a samples blob.
// A bad handle, a generated sound or a file that has no PCM gives 5.
func (md *Media) SoundSamples(h int32) ([]uint16, int32) {
	pcm, rc := md.soundPCM(h)
	if rc != 0 {
		return nil, rc
	}
	return SamplesBlob(pcm), 0
}

// SoundPCM returns the 16 kHz samples of a file sound for a speech job: 1 to
// 1,920,000 samples (120 s). Anything else, as for SoundSamples, gives 5.
func (md *Media) SoundPCM(h int32) ([]float32, int32) {
	pcm, rc := md.soundPCM(h)
	if rc != 0 {
		return nil, rc
	}
	if len(pcm) < 1 || len(pcm) > maxSoundPCM {
		return nil, 5
	}
	return pcm, 0
}

// ImageRGB returns an image as 8-bit RGB triples for a vision job, reduced to
// at most max on the long side by DownscaleRGB (plan V4), with the target size
// and the source size. An unknown handle gives 5; missing pixels count as black.
func (md *Media) ImageRGB(h int32, max int) (rgb []byte, tw, th, w, ht int, rc int32) {
	img := md.liveImage(h)
	if img == nil {
		return nil, 0, 0, 0, 0, 5
	}
	pix := img.pix
	if pix == nil {
		pix = make([]int32, img.w*img.h)
	}
	rgb, tw, th = DownscaleRGB(img.w, img.h, pix, max)
	if rgb == nil {
		return nil, 0, 0, 0, 0, 5
	}
	return rgb, tw, th, img.w, img.h, 0
}

// MicSamples returns count samples of silence: count must be 1..16000, else 5.
func (md *Media) MicSamples(count int32) ([]uint16, int32) {
	if count < 1 || count > maxMicSamples {
		return nil, 5
	}
	return SamplesBlob(make([]float32, count)), 0
}

// AddPCMSound returns a new sound handle whose 16 kHz samples are known (a
// SpeechSound). SoundDuration, SoundSamples and Transcribe read them, the way
// the Node runtime reads addSound(null, pcm16).
func (md *Media) AddPCMSound(pcm16 []float32) int32 {
	id := md.NewSound()
	if md.pcmSounds == nil {
		md.pcmSounds = map[int32][]float32{}
	}
	md.pcmSounds[id] = pcm16
	return id
}

// SoundSeconds returns the length of a sound in seconds: its sample count /
// 16000 for a synthesized sound, else 0, because headless runs decode no files.
func (md *Media) SoundSeconds(h int32) float64 {
	if !md.sounds[h] {
		return 0
	}
	return float64(len(md.pcmSounds[h])) / 16000
}
