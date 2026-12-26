package llamacpp

import (
	"strings"
	"sync"
)

// LogBuffer keeps the last limit bytes written to it; the child's stdout and stderr go here.
// Once full it overwrites its oldest bytes in place, so a chatty child costs no allocation per write.
type LogBuffer struct {
	mu    sync.Mutex
	limit int
	data  []byte
	start int // index of the oldest byte once full
	full  bool
}

func NewLogBuffer(limit int) *LogBuffer { return &LogBuffer{limit: limit} }

func (b *LogBuffer) Write(p []byte) (int, error) {
	n := len(p)
	if b.limit <= 0 || n == 0 {
		return n, nil
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	switch {
	case n >= b.limit:
		if len(b.data) != b.limit {
			b.data = make([]byte, b.limit)
		}
		copy(b.data, p[n-b.limit:])
		b.start, b.full = 0, true
	case !b.full && len(b.data)+n <= b.limit:
		b.data = append(b.data, p...)
		b.full = len(b.data) == b.limit
	case !b.full:
		// The write crosses the limit: keep the newest limit bytes of data+p.
		next := make([]byte, b.limit)
		keep := b.limit - n
		copy(next, b.data[len(b.data)-keep:])
		copy(next[keep:], p)
		b.data, b.start, b.full = next, 0, true
	default:
		end := b.start + n
		if end <= b.limit {
			copy(b.data[b.start:], p)
		} else {
			first := b.limit - b.start
			copy(b.data[b.start:], p[:first])
			copy(b.data, p[first:])
		}
		b.start = end % b.limit
	}
	return n, nil
}

func (b *LogBuffer) String() string {
	b.mu.Lock()
	defer b.mu.Unlock()
	if !b.full || b.start == 0 {
		return strings.TrimSpace(string(b.data))
	}
	var out strings.Builder
	out.Grow(len(b.data))
	out.Write(b.data[b.start:])
	out.Write(b.data[:b.start])
	return strings.TrimSpace(out.String())
}
