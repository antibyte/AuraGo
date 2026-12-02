package unkernel

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"time"

	"github.com/gorilla/websocket"
)

type bridgePending struct {
	ctx      context.Context
	answer   chan bridgeOutcome
	mutating bool
	started  bool // The writer took the frame. Delivery and execution may already have happened.
}

func (p *bridgePending) failure(err error) error {
	if p.started && p.mutating {
		return fmt.Errorf("%w: %w", ErrOutcomeUnknown, err)
	}
	return err
}

type bridgeOutbound struct {
	data      []byte
	requestID string
}

// The hub lock orders queue changes with activation and cancellation. The writer owns all data-frame I/O.
func (c *bridgeConn) enqueue(frame bridgeOutbound) bool {
	if c.closed || c.overflow {
		return false
	}
	if len(c.queue) == bridgeMaxQueued {
		c.overflow = true
		c.queue = nil
	} else {
		c.queue = append(c.queue, frame)
	}
	select {
	case c.wake <- struct{}{}:
	default:
	}
	return !c.overflow
}

func (c *bridgeConn) forgetRequest(id string) {
	delete(c.pending, id)
	c.queue = slices.DeleteFunc(c.queue, func(frame bridgeOutbound) bool { return frame.requestID == id })
}

func (h *Hub) enqueueRequest(c *bridgeConn, id string, frame []byte) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if pending := c.pending[id]; pending != nil && !c.enqueue(bridgeOutbound{data: frame, requestID: id}) {
		c.forgetRequest(id)
		pending.answer <- bridgeOutcome{err: ErrPageGone}
	}
}

func (h *Hub) abort(c *bridgeConn, id string, pending *bridgePending, why error) (json.RawMessage, error) {
	h.mu.Lock()
	if c.pending[id] == nil {
		h.mu.Unlock()
		out := <-pending.answer
		return out.result, out.err
	}
	c.forgetRequest(id)
	if pending.started {
		c.enqueue(bridgeOutbound{data: cancelFrame(id)})
	}
	err := pending.failure(why)
	h.mu.Unlock()
	return nil, err
}

func (h *Hub) nextFrame(c *bridgeConn) (bridgeOutbound, bool) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if c.closed || c.overflow {
		return bridgeOutbound{}, false
	}
	for len(c.queue) > 0 {
		frame := c.queue[0]
		c.queue = slices.Delete(c.queue, 0, 1)
		if frame.requestID == "" {
			return frame, true
		}
		pending := c.pending[frame.requestID]
		if pending == nil {
			continue
		}
		err := pending.ctx.Err()
		switch {
		case err != nil:
		case h.active != c:
			err = ErrPageReplaced
		case !c.status.AgentAllowed:
			err = ErrAgentOff
		case !c.status.Running:
			err = ErrNotRunning
		}
		if err != nil {
			delete(c.pending, frame.requestID)
			pending.answer <- bridgeOutcome{err: err}
			continue
		}
		pending.started = true
		return frame, true
	}
	return bridgeOutbound{}, true
}

func (h *Hub) writeLoop(ctx context.Context, c *bridgeConn, shutdown func()) {
	defer shutdown()
	for {
		select {
		case <-ctx.Done():
			return
		case <-c.wake:
		}
		for {
			frame, open := h.nextFrame(c)
			if !open {
				return
			}
			if frame.data == nil {
				break
			}
			_ = c.ws.SetWriteDeadline(time.Now().Add(bridgeWriteTimeout + time.Duration(len(frame.data)/bridgeWriteChunk)*time.Second))
			if c.ws.WriteMessage(websocket.TextMessage, frame.data) != nil {
				return
			}
		}
	}
}
