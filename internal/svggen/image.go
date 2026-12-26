// Package svggen converts raster images with the local Unlimited-SVG model.
package svggen

import (
	"bytes"
	"errors"
	"image"
	"image/color"
	_ "image/jpeg"
	"image/png"

	"aurago/internal/decisions"

	"golang.org/x/image/draw"
)

const (
	MaxInputBytes = 16 << 20
	maxPixels     = 24_000_000
	encoderSize   = 2048
)

var ErrImage = errors.New("invalid_image")

func prepareImage(data []byte) ([]byte, image.Rectangle, error) {
	if len(data) == 0 || len(data) > MaxInputBytes {
		return nil, image.Rectangle{}, ErrImage
	}
	cfg, format, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || (format != "png" && format != "jpeg") ||
		cfg.Width < 1 || cfg.Height < 1 || cfg.Height > maxPixels/cfg.Width {
		return nil, image.Rectangle{}, ErrImage
	}
	source, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, image.Rectangle{}, ErrImage
	}
	if format == "jpeg" {
		source = decisions.OrientImage(source, data)
	}
	src := source.Bounds()
	long := max(src.Dx(), src.Dy())
	width := max(1, (src.Dx()*encoderSize+long/2)/long)
	height := max(1, (src.Dy()*encoderSize+long/2)/long)
	left, top := (encoderSize-width)/2, (encoderSize-height)/2
	area := image.Rect(left, top, left+width, top+height)
	canvas := image.NewRGBA(image.Rect(0, 0, encoderSize, encoderSize))
	gray := image.NewUniform(color.Gray{Y: 127})
	draw.Draw(canvas, canvas.Bounds(), gray, image.Point{}, draw.Src)
	// An opaque picture replaces the white plate completely, so blend nothing.
	op, opaque := draw.Over, imageOpaque(source)
	if opaque {
		op = draw.Src
	} else {
		draw.Draw(canvas, area, image.White, image.Point{}, draw.Src)
	}
	if src.Dx() == area.Dx() && src.Dy() == area.Dy() {
		draw.Draw(canvas, area, source, src.Min, op)
	} else {
		draw.CatmullRom.Scale(canvas, area, source, src, op, nil)
	}
	var buf bytes.Buffer
	buf.Grow(512 << 10)
	encoder := png.Encoder{CompressionLevel: png.BestSpeed}
	if err := encoder.Encode(&buf, canvas); err != nil {
		return nil, image.Rectangle{}, err
	}
	return buf.Bytes(), area, nil
}

// imageOpaque reports whether every pixel of img is fully opaque. Common decoder
// results answer without a scan.
func imageOpaque(img image.Image) bool {
	switch img.(type) {
	case *image.YCbCr, *image.Gray, *image.Gray16, *image.CMYK:
		return true
	}
	if o, ok := img.(interface{ Opaque() bool }); ok {
		return o.Opaque()
	}
	return false
}
