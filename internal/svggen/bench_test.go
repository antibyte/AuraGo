package svggen

import (
	"bytes"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"strings"
	"testing"
)

func benchRaster(w, h int, alpha uint8) *image.NRGBA {
	img := image.NewNRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			img.SetNRGBA(x, y, color.NRGBA{R: uint8(x * 255 / w), G: uint8(y * 255 / h), B: uint8((x + y) & 255), A: alpha})
		}
	}
	return img
}

func benchPNG(tb testing.TB, img image.Image) []byte {
	tb.Helper()
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		tb.Fatal(err)
	}
	return buf.Bytes()
}

func benchJPEG(tb testing.TB, img image.Image) []byte {
	tb.Helper()
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, img, &jpeg.Options{Quality: 90}); err != nil {
		tb.Fatal(err)
	}
	return buf.Bytes()
}

func BenchmarkPrepareImage(b *testing.B) {
	inputs := []struct {
		name string
		data []byte
	}{
		{"opaque_jpeg_1200x800", benchJPEG(b, benchRaster(1200, 800, 255))},
		{"transparent_png_1200x800", benchPNG(b, benchRaster(1200, 800, 128))},
		{"opaque_png_2048", benchPNG(b, benchRaster(2048, 2048, 255))},
	}
	for _, in := range inputs {
		b.Run(in.name, func(b *testing.B) {
			b.ReportAllocs()
			for i := 0; i < b.N; i++ {
				if _, _, err := prepareImage(in.data); err != nil {
					b.Fatal(err)
				}
			}
		})
	}
}

// benchSVG builds a document of about size bytes with gradients, reusable defs, uses and long paths.
func benchSVG(size int, closed bool) string {
	var sb strings.Builder
	sb.WriteString(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2048 2048">`)
	sb.WriteString(`<defs><linearGradient id="g0"><stop offset="0%" stop-color="#112233"/><stop offset="100%" stop-color="#abcdef"/></linearGradient>`)
	sb.WriteString(`<g id="detail"><circle cx="4" cy="4" r="3" fill="url(#g0)"/><path d="M1 1L4 2L9 9Z"/></g></defs>`)
	for i := 0; sb.Len() < size; i++ {
		switch i % 4 {
		case 0:
			fmt.Fprintf(&sb, `<path d="M %d %d C %d %d %d %d %d %d L %d %d Z" fill="url(#g0)" stroke="#102030" stroke-width="1.5" opacity="0.9"/>`,
				i%2000, i%1900, i%1800, i%1700, i%1600, i%1500, i%1400, i%1300, i%1200, i%1100)
		case 1:
			fmt.Fprintf(&sb, `<rect x="%d" y="%d" width="%d" height="%d" rx="3" fill="#%06x" transform="translate(%d %d)"/>`, i%2000, i%2000, 10+i%90, 10+i%80, i*7919&0xffffff, i%20, i%30)
		case 2:
			fmt.Fprintf(&sb, `<use href="#detail" x="%d" y="%d"/>`, i%2000, i%2000)
		default:
			fmt.Fprintf(&sb, `<g fill="none" stroke="#334455" stroke-linecap="round"><ellipse cx="%d" cy="%d" rx="%d" ry="%d"/></g>`, i%2000, i%2000, 5+i%50, 5+i%40)
		}
	}
	if closed {
		sb.WriteString(`</svg>`)
	} else {
		sb.WriteString(`<path d="M 1 2`)
	}
	return sb.String()
}

func BenchmarkSafeSVG(b *testing.B) {
	raw := benchSVG(180<<10, true)
	area := image.Rect(0, 256, 2048, 1792)
	if _, err := safeSVG(raw, area); err != nil {
		b.Fatal(err)
	}
	b.ReportAllocs()
	b.SetBytes(int64(len(raw)))
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		if _, err := safeSVG(raw, area); err != nil {
			b.Fatal(err)
		}
	}
}

func BenchmarkPreviewSanitize(b *testing.B) {
	raw := benchSVG(180<<10, false)
	area := image.Rect(0, 256, 2048, 1792)
	if _, err := sanitizeSVG(raw, area, true); err != nil {
		b.Fatal(err)
	}
	b.ReportAllocs()
	b.SetBytes(int64(len(raw)))
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		if _, err := sanitizeSVG(raw, area, true); err != nil {
			b.Fatal(err)
		}
	}
}

func BenchmarkReadCompletion(b *testing.B) {
	var stream strings.Builder
	for i := 0; i < 4000; i++ {
		fmt.Fprintf(&stream, "data: {\"content\":\"<path d=\\\"M %d 1\\\"/>\",\"stop\":false}\n\n", i)
	}
	stream.WriteString("data: {\"content\":\"\",\"stop\":true,\"stop_type\":\"word\",\"stopping_word\":\"</svg>\"}\n\n")
	data := stream.String()
	b.ReportAllocs()
	b.SetBytes(int64(len(data)))
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		if _, err := readCompletion(strings.NewReader(data), nil); err != nil {
			b.Fatal(err)
		}
	}
}
