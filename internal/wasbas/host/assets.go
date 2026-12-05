package host

import (
	"bytes"
	"image"
	"image/color"
	"strings"

	// The image decoders LoadImage accepts (P3-10).
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
)

// AssetLoader returns the bytes of a project asset ("assets/…"), or ok=false if it does not exist.
type AssetLoader func(path string) (data []byte, ok bool)

// maxAssetPath is the longest valid asset path in bytes; only ASCII is valid, so bytes are UTF-16 units.
const maxAssetPath = 240

// ValidAssetPath reports whether p is a valid asset path (section 7.4).
func ValidAssetPath(p string) bool {
	rest, ok := strings.CutPrefix(p, "assets/")
	if !ok || rest == "" || len(p) > maxAssetPath {
		return false
	}
	for _, seg := range strings.Split(rest, "/") {
		if !validSegment(seg) {
			return false
		}
	}
	return true
}

// validSegment matches ^[A-Za-z0-9_][A-Za-z0-9 _.-]*$ and does not end with '.' or ' '.
func validSegment(s string) bool {
	if s == "" || s[len(s)-1] == '.' || s[len(s)-1] == ' ' {
		return false
	}
	for i := 0; i < len(s); i++ {
		c := s[i]
		word := c >= 'A' && c <= 'Z' || c >= 'a' && c <= 'z' || c >= '0' && c <= '9' || c == '_'
		if !word && (i == 0 || c != ' ' && c != '.' && c != '-') {
			return false
		}
	}
	return true
}

// asset reads an asset through the loader; a missing one joins AssetsMissing.
func (md *Media) asset(path string) ([]byte, bool) {
	var data []byte
	ok := false
	if md.assets != nil {
		data, ok = md.assets(path)
	}
	if !ok {
		md.noteMissing(path)
	}
	return data, ok
}

// decodeImage decodes a PNG, JPEG or GIF image into binary-alpha pixels (P3-7): a
// pixel is opaque when its alpha through color.NRGBAModel is >= 128. Other data, a
// side of 0 or a side over 2048 pixels gives false (error 53). The size is checked
// before the pixels are decoded.
func decodeImage(data []byte) (*mediaImage, bool) {
	cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || cfg.Width < 1 || cfg.Height < 1 || cfg.Width > maxImageSide || cfg.Height > maxImageSide {
		return nil, false
	}
	src, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, false
	}
	b := src.Bounds()
	w, h := b.Dx(), b.Dy()
	if w < 1 || h < 1 || w > maxImageSide || h > maxImageSide {
		return nil, false
	}
	img := &mediaImage{w: w, h: h, fw: w, fh: h, pix: make([]int32, w*h)}
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			c := color.NRGBAModel.Convert(src.At(b.Min.X+x, b.Min.Y+y)).(color.NRGBA)
			p := int32(-1)
			if c.A >= 128 {
				p = int32(c.R)<<16 | int32(c.G)<<8 | int32(c.B)
			}
			img.pix[y*w+x] = p
		}
	}
	return img, true
}
