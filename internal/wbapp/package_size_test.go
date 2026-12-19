package wbapp

import (
	"strings"
	"testing"
)

// TestLoadPackageTooLarge: an archive over MaxArchive is refused with a message that names the size limit, not the
// checksum.
func TestLoadPackageTooLarge(t *testing.T) {
	_, e := LoadPackage(make([]byte, MaxArchive+1), "anything")
	if e == nil || !strings.Contains(e.Error(), "package too large") || strings.Contains(e.Error(), "SHA-256") {
		t.Fatalf("error = %v", e)
	}
	if _, e = LoadPackage([]byte("small"), "00"); e == nil || !strings.Contains(e.Error(), "SHA-256 mismatch") {
		t.Fatalf("a small wrong package must still report the checksum: %v", e)
	}
}
