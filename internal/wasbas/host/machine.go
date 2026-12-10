package host

import (
	"errors"
	"math"

	"aurago/internal/wasbas/numfmt"
)

// ErrOutputLimit reports that the stdout stream would exceed MaxOutput.
var ErrOutputLimit = errors.New("output limit exceeded")

// ErrInputExhausted reports that input_line found no line left.
var ErrInputExhausted = errors.New("input exhausted")

// MachineOptions configure a Machine. MaxOutput 0 means unlimited; MaxFrames 0
// means no frame limit. KeyEvents and Assets feed the media state (section 7).
// Store is the program's store at the start (P4b-29); nil is an empty store.
// The Machine copies it and never writes it.
type MachineOptions struct {
	Stdin     []string
	Keys      string
	StartMs   int64
	MaxOutput int
	MaxFrames int
	KeyEvents []KeyEvent
	Assets    AssetLoader
	Store     *Store
}

// Machine is the Go host state behind the §4.7 imports: the screen, the stdout stream,
// the virtual clock, the stdin lines and the InKey queue.
type Machine struct {
	Screen  *Screen
	ClockMs int64
	Touched bool
	Media   *Media

	stdin     []string
	keys      []uint16
	out       []uint16
	outBytes  int
	maxOutput int
	store     storeState
}

// NewMachine returns a machine with an empty 80x25 screen, the clock at StartMs
// and fresh media state whose frame advance moves the same clock.
func NewMachine(o MachineOptions) *Machine {
	m := &Machine{Screen: NewScreen(), ClockMs: o.StartMs, stdin: o.Stdin, keys: UTF16(o.Keys), maxOutput: o.MaxOutput, store: loadStore(o.Store)}
	m.Media = NewMedia(o.MaxFrames, o.KeyEvents, o.Assets)
	m.Media.clock, m.Media.startMs = &m.ClockMs, o.StartMs
	return m
}

func unitBytes(c uint16) int {
	switch {
	case c < 0x80:
		return 1
	case c < 0x800:
		return 2
	case c >= 0xD800 && c < 0xE000:
		return 2
	}
	return 3
}

// Print writes text to the screen and appends it to the stdout stream. A chunk that would
// push the stream past MaxOutput is dropped and ErrOutputLimit is returned.
func (m *Machine) Print(text []uint16) error {
	n := m.outBytes
	for _, c := range text {
		n += unitBytes(c)
	}
	if m.maxOutput > 0 && n > m.maxOutput {
		return ErrOutputLimit
	}
	m.outBytes = n
	m.out = append(m.out, text...)
	m.Screen.Print(text)
	return nil
}

// PrintZone prints the zone advance of §6.5 (screen and stream).
func (m *Machine) PrintZone() error { return m.Print(m.Screen.ZoneText()) }

// Cls clears the screen and homes the cursor.
func (m *Machine) Cls() {
	m.Touched = true
	m.Screen.Clear()
}

// Locate moves the cursor; -1 keeps a coordinate. Out-of-range values return 5 and change nothing.
func (m *Machine) Locate(row, col int32) int32 {
	m.Touched = true
	s := m.Screen
	if (row != -1 && (row < 1 || int(row) > s.H)) || (col != -1 && (col < 1 || int(col) > s.W)) {
		return 5
	}
	if row != -1 {
		s.Row = int(row)
	}
	if col != -1 {
		s.Col = int(col)
	}
	return 0
}

// Color sets the colours; -1 keeps one. Values outside 0..15 return 5 and change nothing.
func (m *Machine) Color(fg, bg int32) int32 {
	m.Touched = true
	s := m.Screen
	if (fg != -1 && (fg < 0 || fg > 15)) || (bg != -1 && (bg < 0 || bg > 15)) {
		return 5
	}
	if fg != -1 {
		s.FG = int(fg)
	}
	if bg != -1 {
		s.BG = int(bg)
	}
	return 0
}

// Width resizes and clears the screen: cols 40 or 80; rows -1 (keep), 25, 43 or 50. Else 5.
func (m *Machine) Width(cols, rows int32) int32 {
	m.Touched = true
	s := m.Screen
	if cols != 40 && cols != 80 {
		return 5
	}
	h := s.H
	switch rows {
	case -1:
	case 25, 43, 50:
		h = int(rows)
	default:
		return 5
	}
	s.Resize(int(cols), h)
	return 0
}

// ReadLine delivers the next stdin line and echoes line+"\n" (screen and stream).
// With no line left it returns ErrInputExhausted.
func (m *Machine) ReadLine() ([]uint16, error) {
	if len(m.stdin) == 0 {
		return nil, ErrInputExhausted
	}
	line := UTF16(m.stdin[0])
	m.stdin = m.stdin[1:]
	echo := append(append([]uint16(nil), line...), '\n')
	return line, m.Print(echo)
}

// InKey returns the next code unit of the key queue, or an empty string.
func (m *Machine) InKey() []uint16 {
	if len(m.keys) == 0 {
		return nil
	}
	k := m.keys[0]
	m.keys = m.keys[1:]
	return []uint16{k}
}

// Sleep advances the virtual clock by ms; a negative ms ("until key") returns at once
// and does not consume a key.
func (m *Machine) Sleep(ms int32) {
	if ms > 0 {
		m.ClockMs += int64(ms)
	}
}

// Timer returns the virtual clock in seconds.
func (m *Machine) Timer() float64 { return float64(m.ClockMs) / 1000 }

// Stdout returns the stream as UTF-8 (lone surrogates become U+FFFD).
func (m *Machine) Stdout() string { return UTF8(m.out) }

// MathF64 evaluates the math imports IdxMathSin..IdxMathPow; b is used by math_pow only.
func MathF64(idx int, a, b float64) float64 {
	switch idx {
	case IdxMathSin:
		return math.Sin(a)
	case IdxMathCos:
		return math.Cos(a)
	case IdxMathTan:
		return math.Tan(a)
	case IdxMathAtan:
		return math.Atan(a)
	case IdxMathExp:
		return math.Exp(a)
	case IdxMathLog:
		return math.Log(a)
	case IdxMathPow:
		return math.Pow(a, b)
	}
	panic("host: not a math import")
}

// FormatF64 is wb.fmt_f64 (§6.6).
func FormatF64(x float64) []uint16 { return UTF16(numfmt.FormatDouble(x)) }

// FormatF32 is wb.fmt_f32; x holds a Single exactly.
func FormatF32(x float64) []uint16 { return UTF16(numfmt.FormatSingle(float32(x))) }

// ParseF64 is wb.parse_f64 (Val, §6.6).
func ParseF64(s []uint16) float64 { return numfmt.ParseVal(UTF8(s)) }
