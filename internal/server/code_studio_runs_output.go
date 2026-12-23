package server

import (
	"bytes"
	"io"
	"slices"
	"sync"
	"time"
)

const (
	codeStudioRunRing     = 2 << 20
	codeStudioRunBlock    = 32 << 10
	codeStudioRunBlockMin = 4 << 10
)

// codeStudioRunOutput keeps the last limit bytes of a run, addressed by their offset in
// the whole output. It is a chain of blocks: a written byte never changes, so readers
// get parts of the blocks themselves, without a copy. A reader that holds a dropped
// block keeps only that block alive. Writing never waits for a reader.
type codeStudioRunOutput struct {
	mu     sync.Mutex
	limit  int64
	blocks []codeStudioOutputBlock
	end    int64
	closed bool
	signal chan struct{} // closed by the next change; nil while nobody waits
}

type codeStudioOutputBlock struct {
	offset int64
	data   []byte // grows within its capacity only
}

func newCodeStudioRunOutput(limit int64) *codeStudioRunOutput {
	return &codeStudioRunOutput{limit: limit}
}

// append adds the parts without letting another writer in between.
func (o *codeStudioRunOutput) append(parts ...[]byte) {
	o.mu.Lock()
	defer o.mu.Unlock()
	if o.closed {
		return
	}
	before := o.end
	for _, part := range parts {
		for len(part) > 0 {
			last := len(o.blocks) - 1
			if last < 0 || len(o.blocks[last].data) == cap(o.blocks[last].data) {
				size := min(max(int(o.end), codeStudioRunBlockMin), codeStudioRunBlock)
				o.blocks = append(o.blocks, codeStudioOutputBlock{offset: o.end, data: make([]byte, 0, size)})
				last++
			}
			block := &o.blocks[last]
			n := min(cap(block.data)-len(block.data), len(part))
			block.data = append(block.data, part[:n]...)
			o.end += int64(n)
			part = part[n:]
		}
	}
	drop := 0
	for drop < len(o.blocks)-1 && o.end-o.blocks[drop].offset > o.limit {
		drop++
	}
	o.blocks = slices.Delete(o.blocks, 0, drop)
	if o.end != before {
		o.wakeLocked()
	}
}

func (o *codeStudioRunOutput) wakeLocked() {
	if o.signal != nil {
		close(o.signal)
		o.signal = nil
	}
}

// wake lets every waiting reader look again.
func (o *codeStudioRunOutput) wake() {
	o.mu.Lock()
	o.wakeLocked()
	o.mu.Unlock()
}

// close ends the output; later bytes are ignored.
func (o *codeStudioRunOutput) close() {
	o.mu.Lock()
	o.closed = true
	o.wakeLocked()
	o.mu.Unlock()
}

func (o *codeStudioRunOutput) size() int64 {
	o.mu.Lock()
	defer o.mu.Unlock()
	return o.end
}

// codeStudioOutputPart is what a reader gets for an offset.
type codeStudioOutputPart struct {
	offset int64  // of data; behind the asked offset when bytes were dropped
	data   []byte // must not be changed
	last   bool   // no more bytes behind data now
	closed bool   // no more bytes behind data ever
	// changed is closed by the next change. Only set without data and before the end.
	changed <-chan struct{}
}

func (o *codeStudioRunOutput) read(from int64) codeStudioOutputPart {
	o.mu.Lock()
	defer o.mu.Unlock()
	start := o.end
	if len(o.blocks) > 0 {
		start = o.blocks[0].offset
	}
	part := codeStudioOutputPart{offset: max(from, start), last: true, closed: o.closed}
	if part.offset > o.end {
		part.offset = o.end
	}
	for i := range o.blocks {
		block := &o.blocks[i]
		if at := part.offset - block.offset; at < int64(len(block.data)) {
			part.data = block.data[at:len(block.data):len(block.data)]
			part.last = i == len(o.blocks)-1
			part.closed = o.closed && part.last
			return part
		}
	}
	if !o.closed {
		if o.signal == nil {
			o.signal = make(chan struct{})
		}
		part.changed = o.signal
	}
	return part
}

// tail returns the last n bytes.
func (o *codeStudioRunOutput) tail(n int64) []byte {
	var tail []byte
	for from := max(0, o.size()-n); ; {
		part := o.read(from)
		if len(part.data) == 0 {
			return tail
		}
		tail = append(tail, part.data...)
		from = part.offset + int64(len(part.data))
	}
}

const (
	codeStudioRunLineLimit = 64 << 10
	codeStudioRunLineWait  = 200 * time.Millisecond
)

// codeStudioRunLines writes one of the two streams of a run without a terminal. It
// passes on whole lines, so that a message on the one stream does not cut a line of the
// other, which the page reads as data. An unfinished line waits a short time only.
type codeStudioRunLines struct {
	out   *codeStudioRunOutput
	mu    sync.Mutex
	held  []byte
	timer *time.Timer
}

func (l *codeStudioRunLines) Write(p []byte) (int, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if end := bytes.LastIndexByte(p, '\n') + 1; end > 0 {
		l.out.append(l.held, p[:end])
		l.held = append(l.held[:0], p[end:]...)
	} else {
		l.held = append(l.held, p...)
	}
	if len(l.held) > codeStudioRunLineLimit {
		l.flushLocked()
	}
	switch {
	case len(l.held) == 0:
		if l.timer != nil {
			l.timer.Stop()
		}
	case l.timer == nil:
		l.timer = time.AfterFunc(codeStudioRunLineWait, l.flush)
	default:
		l.timer.Reset(codeStudioRunLineWait)
	}
	return len(p), nil
}

func (l *codeStudioRunLines) flushLocked() {
	l.out.append(l.held)
	l.held = l.held[:0]
}

func (l *codeStudioRunLines) flush() {
	l.mu.Lock()
	defer l.mu.Unlock()
	if len(l.held) > 0 {
		l.flushLocked()
	}
}

// codeStudioRunTerminal writes the output of a terminal as it comes.
type codeStudioRunTerminal struct{ out *codeStudioRunOutput }

func (t codeStudioRunTerminal) Write(p []byte) (int, error) {
	t.out.append(p)
	return len(p), nil
}

// copyCodeStudioRunOutput copies until the stream ends. The buffer is larger than that
// of io.Copy's sources, so a busy program needs few reads.
func copyCodeStudioRunOutput(dst io.Writer, src io.Reader) {
	buffer := make([]byte, codeStudioRunBlock)
	for {
		n, err := src.Read(buffer)
		if n > 0 {
			_, _ = dst.Write(buffer[:n])
		}
		if err != nil {
			return
		}
	}
}
