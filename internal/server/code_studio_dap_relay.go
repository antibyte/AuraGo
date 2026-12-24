package server

import (
	"bufio"
	"context"
	"encoding/binary"
	"errors"
	"io"
	"net"
	"sync"
	"sync/atomic"
)

const (
	codeStudioDAPRelayHead = 9 // letter, number of the connection, length
	codeStudioDAPRelayData = 64 << 10
)

// codeStudioDAPRelay carries connections to the socket of js-debug over the input and output of
// its process. code_studio_dap_start.js is the other end and describes the frames. All
// connections belong to one program and its page, so they may share one stream: a page that
// does not read stops them all, as it stops its program anyway.
type codeStudioDAPRelay struct {
	used    atomic.Bool
	process io.Writer
	frames  chan []byte
	ended   chan struct{} // closed when the process says nothing more

	mu          sync.Mutex // held for no call
	last        uint32
	connections map[uint32]*codeStudioDAPRelayed
}

func newCodeStudioDAPRelay(process io.Writer) *codeStudioDAPRelay {
	return &codeStudioDAPRelay{process: process, frames: make(chan []byte), ended: make(chan struct{}),
		connections: map[uint32]*codeStudioDAPRelayed{}}
}

func codeStudioDAPRelayFrame(kind byte, id uint32, data []byte) []byte {
	frame := make([]byte, codeStudioDAPRelayHead, codeStudioDAPRelayHead+len(data))
	frame[0] = kind
	binary.BigEndian.PutUint32(frame[1:], id)
	binary.BigEndian.PutUint32(frame[5:], uint32(len(data)))
	return append(frame, data...)
}

// send writes the frames of all connections until the process has ended.
func (r *codeStudioDAPRelay) send() {
	for {
		select {
		case frame := <-r.frames:
			if _, err := r.process.Write(frame); err != nil {
				<-r.ended // the output tells the connections
				return
			}
		case <-r.ended:
			return
		}
	}
}

// receive hands out what the process sends, until it ends.
func (r *codeStudioDAPRelay) receive(output *bufio.Reader) {
	_ = r.receiveFrames(output)
	close(r.ended)
	r.mu.Lock()
	open := r.connections
	r.connections = nil
	r.mu.Unlock()
	for _, conn := range open {
		_ = conn.out.CloseWithError(io.ErrUnexpectedEOF)
	}
	_, _ = io.Copy(io.Discard, output)
}

func (r *codeStudioDAPRelay) receiveFrames(output *bufio.Reader) error {
	var head [codeStudioDAPRelayHead]byte
	for {
		if _, err := io.ReadFull(output, head[:]); err != nil {
			return err
		}
		id := binary.BigEndian.Uint32(head[1:])
		data := io.LimitReader(output, int64(binary.BigEndian.Uint32(head[5:])))
		r.mu.Lock()
		conn := r.connections[id]
		if head[0] == 'x' {
			delete(r.connections, id)
		}
		r.mu.Unlock()
		switch {
		case head[0] != 'o' && head[0] != 'd' && head[0] != 'x':
			return errors.New("the process of js-debug sent something that is no frame")
		case conn == nil: // closed here while this was under way
		case head[0] == 'o':
			select {
			case conn.opened <- struct{}{}:
			default: // said twice
			}
		case head[0] == 'd':
			_, _ = io.Copy(conn.out, data)
		case head[0] == 'x':
			close(conn.over)
			_ = conn.out.Close()
		}
		if _, err := io.Copy(io.Discard, data); err != nil {
			return err
		}
	}
}

// codeStudioDAPRelayed is one connection of a relay.
type codeStudioDAPRelayed struct {
	relay  *codeStudioDAPRelay
	id     uint32
	opened chan struct{} // gets one value when js-debug has taken the connection
	over   chan struct{} // closed when js-debug has closed it
	in     *io.PipeReader
	out    *io.PipeWriter
	once   sync.Once
	closed chan struct{}
}

func (r *codeStudioDAPRelay) dial(ctx context.Context) (io.ReadWriteCloser, error) {
	conn := &codeStudioDAPRelayed{relay: r, opened: make(chan struct{}, 1), over: make(chan struct{}), closed: make(chan struct{})}
	conn.in, conn.out = io.Pipe()
	r.mu.Lock()
	if r.connections == nil {
		r.mu.Unlock()
		return nil, codeStudioSocketRefused(io.ErrUnexpectedEOF)
	}
	r.last++
	conn.id = r.last
	r.connections[conn.id] = conn
	r.mu.Unlock()
	select {
	case r.frames <- codeStudioDAPRelayFrame('o', conn.id, nil):
		select {
		case <-conn.opened:
			return conn, nil
		case <-conn.over:
		case <-r.ended:
		case <-ctx.Done():
		}
	case <-r.ended:
	case <-ctx.Done():
	}
	_ = conn.Close()
	if ctx.Err() != nil {
		return nil, codeStudioCanceledStart(ctx)
	}
	return nil, codeStudioSocketRefused(nil)
}

func (c *codeStudioDAPRelayed) Read(p []byte) (int, error) {
	n, err := c.in.Read(p)
	if errors.Is(err, io.ErrClosedPipe) {
		err = net.ErrClosed
	}
	return n, err
}

// Write returns when the data is on its way: the next frame waits until this one is written.
func (c *codeStudioDAPRelayed) Write(p []byte) (int, error) {
	written := 0
	for len(p) > 0 {
		part := p[:min(len(p), codeStudioDAPRelayData)]
		select {
		case <-c.closed:
			return written, net.ErrClosed
		case <-c.over:
			return written, io.ErrClosedPipe
		default:
		}
		select {
		case c.relay.frames <- codeStudioDAPRelayFrame('d', c.id, part):
		case <-c.closed:
			return written, net.ErrClosed
		case <-c.over:
			return written, io.ErrClosedPipe
		case <-c.relay.ended:
			return written, io.ErrClosedPipe
		}
		written += len(part)
		p = p[len(part):]
	}
	return written, nil
}

// Close returns at once, also when the process takes nothing.
func (c *codeStudioDAPRelayed) Close() error {
	err := net.ErrClosed
	c.once.Do(func() {
		err = nil
		close(c.closed)
		_ = c.in.Close()
		r := c.relay
		r.mu.Lock()
		_, open := r.connections[c.id]
		delete(r.connections, c.id)
		r.mu.Unlock()
		if !open {
			return
		}
		go func() {
			select {
			case r.frames <- codeStudioDAPRelayFrame('x', c.id, nil):
			case <-r.ended:
			}
		}()
	})
	return err
}
