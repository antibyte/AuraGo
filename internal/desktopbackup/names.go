package desktopbackup

import (
	"errors"
	"fmt"
	"strings"
	"unicode"
	"unicode/utf16"
	"unicode/utf8"

	"golang.org/x/text/unicode/norm"

	"aurago/internal/fileutil"
)

// ErrName marks a path that cannot be stored or restored (ReasonNameNotSupported).
var ErrName = errors.New("desktop backup name not supported")

const maxComponentLength = 255

// CheckPath checks a slash-separated relative path for the system goos. The
// length limit counts UTF-16 units on Windows and bytes elsewhere.
func CheckPath(p, goos string) error {
	if err := checkStructure(p); err != nil {
		return err
	}
	for _, part := range strings.Split(p, "/") {
		length := len(part)
		if goos == "windows" {
			length = len(utf16.Encode([]rune(part)))
			switch {
			case strings.ContainsAny(part, `<>:"|?*`):
				return nameError(p, "character Windows does not allow")
			case strings.HasSuffix(part, ".") || strings.HasSuffix(part, " "):
				return nameError(p, "trailing dot or space")
			case fileutil.IsWindowsDeviceName(part):
				return nameError(p, "Windows device name")
			}
		}
		if length > maxComponentLength {
			return nameError(p, "name too long")
		}
	}
	return nil
}

// checkStructure holds the rules that apply on every system.
func checkStructure(p string) error {
	switch {
	case p == "":
		return nameError(p, "empty path")
	case !utf8.ValidString(p):
		return nameError(p, "invalid UTF-8")
	case strings.ContainsRune(p, '\\'):
		return nameError(p, "backslash")
	case strings.IndexFunc(p, unicode.IsControl) >= 0:
		return nameError(p, "control character")
	}
	// An absolute path starts with an empty part.
	for _, part := range strings.Split(p, "/") {
		if part == "" || part == "." || part == ".." {
			return nameError(p, "empty, \".\" or \"..\" part")
		}
	}
	return nil
}

func nameError(p, why string) error { return fmt.Errorf("%w: %s: %q", ErrName, why, p) }

// FoldKey returns the key under which two paths name the same file on goos:
// case-insensitive on Windows and macOS, and independent of the Unicode
// normalization form on macOS.
func FoldKey(p, goos string) string {
	switch goos {
	case "windows":
		return strings.ToUpper(p)
	case "darwin":
		return strings.ToUpper(norm.NFD.String(p))
	}
	return p
}
