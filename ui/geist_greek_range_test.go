package ui

import (
	"io/fs"
	"os"
	"regexp"
	"strconv"
	"strings"
	"testing"
)

// The Geist files draw small omega with the capital glyph and hold only six Greek letters, so every
// Geist face leaves the Greek block to the next font and keeps the space, which sets the line metrics.
func TestGeistFacesLeaveGreekToTheFallbackFont(t *testing.T) {
	faceRe := regexp.MustCompile(`@font-face\s*\{[^}]*\}`)
	rangeRe := regexp.MustCompile(`unicode-range\s*:\s*([^;}]+)`)
	sources := 0
	err := fs.WalkDir(os.DirFS("."), ".", func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() && (path == "js/vendor" || path == "unkernel") {
			return fs.SkipDir
		}
		if d.IsDir() || !strings.HasSuffix(path, ".css") {
			return nil
		}
		data, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		for _, face := range faceRe.FindAllString(stripCSSComments(string(data)), -1) {
			if !strings.Contains(face, "/fonts/Geist-") {
				continue
			}
			if !strings.HasSuffix(path, ".bundle.css") {
				sources++
			}
			match := rangeRe.FindStringSubmatch(face)
			if match == nil {
				t.Errorf("%s: Geist face without unicode-range: %s", path, face)
				continue
			}
			space := false
			for _, part := range strings.Split(match[1], ",") {
				from, to, isSpan := strings.Cut(strings.TrimPrefix(strings.ToUpper(strings.TrimSpace(part)), "U+"), "-")
				if !isSpan {
					to = from
				}
				lo, errLo := strconv.ParseUint(from, 16, 32)
				hi, errHi := strconv.ParseUint(to, 16, 32)
				if errLo != nil || errHi != nil {
					t.Errorf("%s: unsupported unicode-range entry %q", path, part)
					continue
				}
				if lo <= 0x3FF && hi >= 0x370 {
					t.Errorf("%s: unicode-range entry %q covers Greek", path, part)
				}
				space = space || (lo <= 0x20 && hi >= 0x20)
			}
			if !space {
				t.Errorf("%s: unicode-range %q lacks U+0020", path, match[1])
			}
		}
		return nil
	})
	if err != nil {
		t.Fatalf("walk ui: %v", err)
	}
	if sources < 13 {
		t.Fatalf("found %d Geist source faces, want at least 13", sources)
	}
}
