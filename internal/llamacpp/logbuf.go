package llamacpp

import (
	"strings"
	"sync"
)

// LogBuffer keeps the last limit bytes written to it; the child's stdout and stderr go here.
type LogBuffer struct {
	mu    sync.Mutex
	limit int
	data  []byte
}

func NewLogBuffer(limit int) *LogBuffer { return &LogBuffer{limit: limit} }

func (b *LogBuffer) Write(p []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.data = append(b.data, p...)
	if len(b.data) > b.limit {
		b.data = append([]byte(nil), b.data[len(b.data)-b.limit:]...)
	}
	return len(p), nil
}

func (b *LogBuffer) String() string {
	b.mu.Lock()
	defer b.mu.Unlock()
	return strings.TrimSpace(string(b.data))
}
