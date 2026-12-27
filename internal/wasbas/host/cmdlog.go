package host

import (
	"math"
	"strings"
)

// Command is one logged host call (section 7.8).
type Command struct {
	Name string `json:"name"`
	Args []any  `json:"args"` // int64, float64 or string; non-finite floats as "NaN", "Infinity", "-Infinity"
}

// CommandLog is the headless command log (section 7.8).
type CommandLog struct {
	Counts map[string]int `json:"counts"` // never nil
	Last   []Command      `json:"last"`   // never nil; oldest first; at most 64
}

// lastKeep is how many calls CommandLog.Last keeps.
const lastKeep = 64

// argUnits is how many UTF-16 units of a String argument the log keeps.
const argUnits = 64

// cmdLog records the calls of the wb_gfx, wb_in and wb_snd imports.
type cmdLog struct {
	counts map[string]int
	ring   [lastKeep]Command
	n      int
}

// record counts a call by its full name and, unless it is a wb_in call, keeps it
// in the ring of the last 64 calls.
func (l *cmdLog) record(name string, args []any) {
	if l.counts == nil {
		l.counts = map[string]int{}
	}
	l.counts[name]++
	if strings.HasPrefix(name, "wb_in.") {
		return
	}
	round := roundsF64(name)
	out := make([]any, len(args))
	for i, a := range args {
		if f, ok := a.(float64); ok && round && !math.IsNaN(f) && !math.IsInf(f, 0) {
			a = math.Floor(float64(f*1e6)+0.5) / 1e6
		}
		out[i] = logValue(a)
	}
	l.ring[l.n%lastKeep] = Command{Name: name, Args: out}
	l.n++
}

// roundsF64 reports whether the f64 arguments of a call are logged rounded to
// six decimals (P6 Part 0 P6-11): every 3D and physics call and
// wb_snd.emit_sound, so Go and V8 agree when a last bit differs.
func roundsF64(name string) bool {
	return strings.HasPrefix(name, "wb_g3d.") || strings.HasPrefix(name, "wb_phys.") || strings.HasPrefix(name, "wb_phys2.") || name == "wb_snd.emit_sound"
}

// snapshot returns a copy of the log with Last oldest first.
func (l *cmdLog) snapshot() CommandLog {
	out := CommandLog{Counts: make(map[string]int, len(l.counts)), Last: []Command{}}
	for k, v := range l.counts {
		out.Counts[k] = v
	}
	first := max(l.n-lastKeep, 0)
	for i := first; i < l.n; i++ {
		c := l.ring[i%lastKeep]
		out.Last = append(out.Last, Command{Name: c.Name, Args: append([]any{}, c.Args...)})
	}
	return out
}

// logValue converts one argument to its logged form: integers as int64, non-finite
// floats as strings, Strings cut to 64 UTF-16 units and made well-formed.
func logValue(a any) any {
	switch v := a.(type) {
	case int:
		return int64(v)
	case int32:
		return int64(v)
	case float64:
		switch {
		case math.IsNaN(v):
			return "NaN"
		case math.IsInf(v, 1):
			return "Infinity"
		case math.IsInf(v, -1):
			return "-Infinity"
		}
		return v
	case string:
		return clipUnits(UTF16(v))
	}
	return a
}

// clipUnits keeps the first argUnits UTF-16 units, then decodes them with
// unicode/utf16.Decode, so a lone surrogate (cut or original) becomes U+FFFD.
func clipUnits(u []uint16) string { return UTF8(u[:min(len(u), argUnits)]) }
