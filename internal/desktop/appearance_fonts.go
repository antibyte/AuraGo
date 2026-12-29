package desktop

import (
	"encoding/binary"
	"path"
	"strings"
	"unicode"
	"unicode/utf8"

	"golang.org/x/image/font/sfnt"
)

func appearanceLabel(raw string) string {
	if !utf8.ValidString(raw) {
		return ""
	}
	name := strings.TrimSpace(strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || unicode.Is(unicode.Bidi_Control, r) {
			return -1
		}
		return r
	}, raw))
	if utf8.RuneCountInString(name) > 96 {
		name = string([]rune(name)[:96])
	}
	return name
}

func parseDesktopFont(data []byte, name string) (string, string, error) {
	if len(data) < 48 || len(data) > FontLimit {
		return "", "", ErrAppearanceInvalid
	}
	name = path.Base(strings.ReplaceAll(name, "\\", "/"))
	name = appearanceLabel(strings.TrimSuffix(name, path.Ext(name)))
	format := ""
	switch string(data[:4]) {
	case "\x00\x01\x00\x00", "OTTO", "true":
		parsed, err := sfnt.Parse(data)
		if err != nil || parsed.NumGlyphs() == 0 {
			return "", "", ErrAppearanceInvalid
		}
		if full, err := parsed.Name(nil, sfnt.NameIDFull); err == nil && appearanceLabel(full) != "" {
			name = appearanceLabel(full)
		}
		format = "ttf"
		if string(data[:4]) == "OTTO" {
			format = "otf"
		}
	case "wOFF", "wOF2":
		// Bound the webfont container here. FontFace validates the compressed
		// tables before upload and again when the installed face is used.
		be := binary.BigEndian
		tables := int(be.Uint16(data[12:]))
		size := be.Uint32(data[16:])
		if be.Uint32(data[8:]) != uint32(len(data)) || tables == 0 || tables > 256 || be.Uint16(data[14:]) != 0 ||
			size < uint32(12+16*tables) || size > 32<<20 ||
			(string(data[4:8]) != "OTTO" && be.Uint32(data[4:]) != 0x10000) {
			return "", "", ErrAppearanceInvalid
		}
		if string(data[:4]) == "wOF2" {
			compressed := be.Uint32(data[20:])
			if compressed == 0 || int64(compressed)+int64(48+tables*2) > int64(len(data)) {
				return "", "", ErrAppearanceInvalid
			}
			format = "woff2"
		} else {
			if len(data) < 44+20*tables {
				return "", "", ErrAppearanceInvalid
			}
			for i := 0; i < tables; i++ {
				table := data[44+i*20:]
				off, compressed, original := be.Uint32(table[4:]), be.Uint32(table[8:]), be.Uint32(table[12:])
				if off < uint32(44+20*tables) || uint64(off)+uint64(compressed) > uint64(len(data)) || compressed > original || original > size {
					return "", "", ErrAppearanceInvalid
				}
			}
			format = "woff"
		}
	default:
		return "", "", ErrAppearanceInvalid
	}
	if name == "" || name == "." || name == ".." {
		return "", "", ErrAppearanceInvalid
	}
	return format, name, nil
}
