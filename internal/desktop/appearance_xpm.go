package desktop

import (
	"bytes"
	"image"
	"image/color"
	"image/png"
	"strconv"
	"strings"

	"golang.org/x/image/colornames"
)

// XPM is a legacy freedesktop format unsupported by browsers. Read only the
// static XPM2 rows or XPM3 string literals, never interpret surrounding C.
func iconXPM(data []byte) ([]byte, int64) {
	var rows []string
	src := strings.TrimSpace(string(data))
	plain := strings.HasPrefix(src, "! XPM2")
	if !plain && !strings.HasPrefix(src, "/* XPM */") {
		return nil, 0
	}
	for line := range strings.SplitSeq(string(data), "\n") {
		line = strings.TrimSuffix(line, "\r")
		if len(line) > 2048*8+32 {
			return nil, 0
		}
		if plain {
			if strings.HasPrefix(line, "!") || len(line) == 0 {
				continue
			}
		} else {
			line = strings.TrimSpace(line)
			if !strings.HasPrefix(line, `"`) {
				continue
			}
			end := strings.LastIndexByte(line, '"')
			if end <= 0 {
				return nil, 0
			}
			var err error
			line, err = strconv.Unquote(line[:end+1])
			if err != nil {
				return nil, 0
			}
		}
		if len(rows) > 1+4096+2048 {
			return nil, 0
		}
		rows = append(rows, line)
	}
	if len(rows) == 0 {
		return nil, 0
	}
	header := strings.Fields(rows[0])
	if len(header) < 4 {
		return nil, 0
	}
	width, _ := strconv.Atoi(header[0])
	height, _ := strconv.Atoi(header[1])
	colors, _ := strconv.Atoi(header[2])
	cpp, _ := strconv.Atoi(header[3])
	if width < 1 || width > 2048 || height < 1 || height > 2048 || colors < 1 || colors > 4096 || cpp < 1 || cpp > 8 || len(rows) < 1+colors+height {
		return nil, 0
	}
	palette := make(map[string]color.RGBA, colors)
	for _, line := range rows[1 : colors+1] {
		if len(line) <= cpp {
			return nil, 0
		}
		fields := strings.Fields(line[cpp:])
		var value string
		for i, key := range fields {
			if key == "c" {
				for _, v := range fields[i+1:] {
					if v == "m" || v == "g" || v == "g4" || v == "s" {
						break
					}
					if len(value)+len(v) > 64 {
						return nil, 0
					}
					value += v
				}
				break
			}
		}
		shade, ok := iconXPMColor(strings.ToLower(value))
		if !ok {
			return nil, 0
		}
		palette[line[:cpp]] = shade
	}
	imageRows := rows[1+colors : 1+colors+height]
	for _, line := range imageRows {
		if len(line) != width*cpp {
			return nil, 0
		}
	}
	img := image.NewRGBA(image.Rect(0, 0, width, height))
	for y, line := range imageRows {
		for x := 0; x < width; x++ {
			shade, ok := palette[line[x*cpp:(x+1)*cpp]]
			if !ok {
				return nil, 0
			}
			img.SetRGBA(x, y, shade)
		}
	}
	var buf bytes.Buffer
	if png.Encode(&buf, img) != nil || buf.Len() > iconFileLimit {
		return nil, 0
	}
	return buf.Bytes(), int64(width) * int64(height)
}

func iconXPMColor(value string) (color.RGBA, bool) {
	if value == "none" {
		return color.RGBA{}, true
	}
	if !strings.HasPrefix(value, "#") {
		shade, ok := colornames.Map[value]
		return shade, ok
	}
	hex := value[1:]
	digits := len(hex) / 3
	if digits < 1 || digits > 4 || 3*digits != len(hex) {
		return color.RGBA{}, false
	}
	var rgb [3]uint8
	for i := range rgb {
		v, err := strconv.ParseUint(hex[i*digits:(i+1)*digits], 16, 16)
		if err != nil {
			return color.RGBA{}, false
		}
		rgb[i] = uint8(v * 255 / ((1 << (4 * digits)) - 1))
	}
	return color.RGBA{R: rgb[0], G: rgb[1], B: rgb[2], A: 255}, true
}
