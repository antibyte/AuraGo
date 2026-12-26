package llamacpp

import (
	"strings"
	"testing"
)

func TestLogBufferKeepsTail(t *testing.T) {
	for _, tc := range []struct {
		name   string
		limit  int
		writes []string
		want   string
	}{
		{"under limit", 16, []string{"abc", "def"}, "abcdef"},
		{"exact limit", 6, []string{"abc", "def"}, "abcdef"},
		{"wrap once", 6, []string{"abcd", "efgh"}, "cdefgh"},
		{"wrap multiple", 5, []string{"abc", "def", "ghi", "jkl"}, "hijkl"},
		{"single write above limit", 4, []string{"0123456789"}, "6789"},
		{"write above limit after data", 4, []string{"ab", "0123456789"}, "6789"},
		{"exact write after full", 4, []string{"abcd", "wxyz"}, "wxyz"},
		{"trim spaces", 8, []string{"  ab  "}, "ab"},
		{"zero limit", 0, []string{"abc"}, ""},
		{"negative limit", -1, []string{"abc"}, ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			b := NewLogBuffer(tc.limit)
			for _, w := range tc.writes {
				n, err := b.Write([]byte(w))
				if n != len(w) || err != nil {
					t.Fatalf("Write(%q) = %d, %v", w, n, err)
				}
			}
			if got := b.String(); got != tc.want {
				t.Fatalf("String() = %q, want %q", got, tc.want)
			}
		})
	}
}

func TestLogBufferMatchesReference(t *testing.T) {
	const limit = 37
	b := NewLogBuffer(limit)
	var all []byte
	for i := 0; i < 400; i++ {
		chunk := strings.Repeat(string(rune('a'+i%26)), 1+(i*7)%23)
		all = append(all, chunk...)
		if _, err := b.Write([]byte(chunk)); err != nil {
			t.Fatal(err)
		}
		tail := all
		if len(tail) > limit {
			tail = tail[len(tail)-limit:]
		}
		if got, want := b.String(), strings.TrimSpace(string(tail)); got != want {
			t.Fatalf("after write %d: %q, want %q", i, got, want)
		}
	}
}

func BenchmarkLogBufferWrite(b *testing.B) {
	buffer := NewLogBuffer(256 << 10)
	line := []byte(strings.Repeat("x", 255) + "\n")
	for i := 0; i < 2048; i++ {
		_, _ = buffer.Write(line)
	}
	b.ReportAllocs()
	b.SetBytes(int64(len(line)))
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		_, _ = buffer.Write(line)
	}
}
