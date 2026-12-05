package host

import (
	"strings"
	"testing"
)

func TestScreenWrapScrollAndControls(t *testing.T) {
	cases := []struct {
		name string
		text string
		want string
	}{
		{"wrap", strings.Repeat("x", 80) + "y", strings.Repeat("x", 80) + "\ny\n"},
		{"rest at W+1", strings.Repeat("x", 80) + "\nz", strings.Repeat("x", 80) + "\nz\n"},
		{"scroll", "top" + strings.Repeat("\n", 25) + "z", strings.Repeat("\n", 24) + "z\n"},
		{"tab", "a\tb", "a       b\n"},
		{"cr", "abc\rX", "Xbc\n"},
		{"control", string(rune(1)) + "a", " a\n"},
		{"empty", "\n\n", ""},
	}
	for _, c := range cases {
		s := NewScreen()
		s.Print(UTF16(c.text))
		if got := s.Render(); got != c.want {
			t.Errorf("%s: Render = %q, want %q", c.name, got, c.want)
		}
	}
}

func TestScreenZoneText(t *testing.T) {
	s := NewScreen()
	for _, c := range []struct{ col, n int }{{1, 14}, {3, 12}, {15, 14}, {57, 14}, {66, 5}, {71, -1}, {81, -1}} {
		s.Col = c.col
		z := s.ZoneText()
		if c.n < 0 {
			if len(z) != 1 || z[0] != '\n' {
				t.Errorf("col %d: zone %q, want newline", c.col, UTF8(z))
			}
			continue
		}
		if len(z) != c.n || strings.Trim(UTF8(z), " ") != "" {
			t.Errorf("col %d: zone %q, want %d spaces", c.col, UTF8(z), c.n)
		}
	}
}

func TestScreenResizeAndClear(t *testing.T) {
	s := NewScreen()
	s.Print(UTF16("hi"))
	s.Resize(40, 50)
	if s.W != 40 || s.H != 50 || s.Row != 1 || s.Col != 1 || s.Render() != "" {
		t.Fatalf("after Resize: %dx%d at %d,%d render %q", s.W, s.H, s.Row, s.Col, s.Render())
	}
	s.Print(UTF16(strings.Repeat("y", 41)))
	if got := s.Render(); got != strings.Repeat("y", 40)+"\ny\n" {
		t.Fatalf("40-column wrap = %q", got)
	}
	s.Clear()
	if s.Render() != "" || s.Row != 1 || s.Col != 1 {
		t.Fatal("Clear must blank the grid and home the cursor")
	}
}
