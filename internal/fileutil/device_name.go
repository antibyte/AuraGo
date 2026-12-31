package fileutil

import "strings"

// IsWindowsDeviceName reports whether Windows opens a path segment as a
// device. Win32 resolves these names in every directory and ignores anything
// after the first dot or colon plus trailing spaces, so "Pictures/com1 .png"
// would write to a serial port instead of a file.
func IsWindowsDeviceName(segment string) bool {
	base := segment
	if i := strings.IndexAny(base, ".:"); i >= 0 {
		base = base[:i]
	}
	base = strings.ToUpper(strings.TrimRight(base, ". "))
	switch base {
	case "CON", "PRN", "AUX", "NUL", "CONIN$", "CONOUT$":
		return true
	}
	if !strings.HasPrefix(base, "COM") && !strings.HasPrefix(base, "LPT") {
		return false
	}
	switch base[3:] {
	case "0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "¹", "²", "³":
		return true
	}
	return false
}
