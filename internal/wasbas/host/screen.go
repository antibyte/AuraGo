package host

import "unicode/utf16"

// Screen is the console grid of Part 0 §6.5. Cells hold UTF-16 code units; Row and Col are 1-based.
// Col may rest at W+1 after writing the last column (pending wrap).
type Screen struct {
	W     int
	H     int
	Row   int
	Col   int
	FG    int
	BG    int
	cells []uint16
}

// NewScreen returns an empty 80x25 screen with fg 7 and bg 0.
func NewScreen() *Screen {
	s := &Screen{FG: 7}
	s.Resize(80, 25)
	return s
}

// Resize sets the grid size and clears it (colours are kept).
func (s *Screen) Resize(w, h int) {
	s.W, s.H = w, h
	s.cells = make([]uint16, w*h)
	s.Clear()
}

// Clear blanks every cell and homes the cursor.
func (s *Screen) Clear() {
	for i := range s.cells {
		s.cells[i] = ' '
	}
	s.Row, s.Col = 1, 1
}

func (s *Screen) newline() {
	s.Col = 1
	s.Row++
	if s.Row > s.H {
		copy(s.cells, s.cells[s.W:])
		last := s.cells[(s.H-1)*s.W:]
		for i := range last {
			last[i] = ' '
		}
		s.Row = s.H
	}
}

func (s *Screen) put(c uint16) {
	if s.Col > s.W {
		s.newline()
	}
	if c < 32 {
		c = ' '
	}
	s.cells[(s.Row-1)*s.W+s.Col-1] = c
	s.Col++
}

// Print writes text code unit by code unit (§6.5).
func (s *Screen) Print(text []uint16) {
	for _, c := range text {
		switch c {
		case '\n':
			s.newline()
		case '\r':
			s.Col = 1
		case '\t':
			s.put(' ')
			for (s.Col-1)%8 != 0 {
				s.put(' ')
			}
		default:
			s.put(c)
		}
	}
}

// ZoneText returns the text print_zone emits at the current cursor: spaces up to the next
// 14-column zone, or a newline when that zone starts beyond the last column.
func (s *Screen) ZoneText() []uint16 {
	next := ((s.Col-1)/14+1)*14 + 1
	if next > s.W {
		return []uint16{'\n'}
	}
	out := make([]uint16, next-s.Col)
	for i := range out {
		out[i] = ' '
	}
	return out
}

// Render returns the §6.5 rendering: rows without trailing spaces, trailing empty rows dropped,
// each remaining row followed by "\n", as UTF-8.
func (s *Screen) Render() string {
	rows := make([][]uint16, 0, s.H)
	for r := 0; r < s.H; r++ {
		row := s.cells[r*s.W : (r+1)*s.W]
		n := len(row)
		for n > 0 && row[n-1] == ' ' {
			n--
		}
		rows = append(rows, row[:n])
	}
	for len(rows) > 0 && len(rows[len(rows)-1]) == 0 {
		rows = rows[:len(rows)-1]
	}
	var u []uint16
	for _, row := range rows {
		u = append(u, row...)
		u = append(u, '\n')
	}
	return UTF8(u)
}

// UTF8 converts UTF-16 code units to UTF-8; lone surrogates become U+FFFD.
func UTF8(u []uint16) string { return string(utf16.Decode(u)) }

// UTF16 converts a Go string to UTF-16 code units.
func UTF16(s string) []uint16 { return utf16.Encode([]rune(s)) }
