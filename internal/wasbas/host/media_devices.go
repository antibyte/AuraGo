package host

// Headless stand-ins for the media rows 315-335 (plan C8): live camera image,
// pixels, polygons, sound samples and microphone samples. No device exists
// here, so the microphone gives silence and the camera never delivers a frame.

const (
	maxPolygonPoints = 4096
	maxMicSamples    = 16000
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
	w, hh, pix, ok := ReadPixels(u)
	if !ok || w != img.w || hh != img.h {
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
	xy, ok := ReadPoints(u)
	if !ok || len(xy)/2 > maxPolygonPoints {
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

// SoundSamples returns the 16 kHz samples of a file sound as a samples blob.
// A bad handle, a generated sound or a file that has no PCM gives 5.
func (md *Media) SoundSamples(h int32) ([]uint16, int32) {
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
	return SamplesBlob(pcm), 0
}

// MicSamples returns count samples of silence: count must be 1..16000, else 5.
func (md *Media) MicSamples(count int32) ([]uint16, int32) {
	if count < 1 || count > maxMicSamples {
		return nil, 5
	}
	return SamplesBlob(make([]float32, count)), 0
}
