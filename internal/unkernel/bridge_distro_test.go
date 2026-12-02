package unkernel

import (
	"strings"
	"testing"
	"unicode/utf8"
)

func TestCutDistroKeepsUTF8Whole(t *testing.T) {
	for _, test := range []struct{ name, in, want string }{
		{"short", "alpine", "alpine"},
		{"exact", strings.Repeat("a", 32), strings.Repeat("a", 32)},
		{"ascii long", strings.Repeat("a", 40), strings.Repeat("a", 32)},
		{"split two-byte", strings.Repeat("a", 31) + "é" + "x", strings.Repeat("a", 31)},
		{"fits two-byte", strings.Repeat("a", 30) + "éx", strings.Repeat("a", 30) + "é"},
		{"split four-byte", strings.Repeat("a", 30) + "😀", strings.Repeat("a", 30)},
	} {
		t.Run(test.name, func(t *testing.T) {
			got := cutDistro(test.in)
			if got != test.want || len(got) > bridgeDistroMax || !utf8.ValidString(got) {
				t.Fatalf("cutDistro(%q) = %q, want %q", test.in, got, test.want)
			}
		})
	}
}
