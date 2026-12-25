package server

import (
	"context"
	"net/http"
	"sync"
	"sync/atomic"
	"time"
)

// Requests that only read, but for a long time: a download and the list of all files. They
// end with the login and the settings that have allowed them, like a socket.

// beginCodeStudioReading returns a context that ends when the login or the settings no longer
// allow the request, or when the page leaves.
func (h codeStudioHandlers) beginCodeStudioReading(r *http.Request, b codeStudioBackend) (context.Context, context.CancelFunc, error) {
	access := h.server.codeStudioAccessOf(r, b.Info().ID)
	access.reads = true
	ctx, done, err := h.server.beginDesktopOperation(withCodeStudioWork(r.Context()), desktopRead)
	if err != nil {
		return nil, nil, access.interruption()
	}
	ctx, leave := access.hold(ctx)
	return ctx, func() { leave(); done() }, nil
}

// codeStudioReadingEnded returns why the context of beginCodeStudioReading has ended, for a
// page that is still there.
func codeStudioReadingEnded(ctx context.Context) error {
	access, _ := ctx.Value(codeStudioAccessKey{}).(*codeStudioAccess)
	return access.interruption()
}

// codeStudioLongAnswer is the body of such a request. It ends when nobody takes anything of it
// for the time of stall, and with ctx, also in a write that waits for the page.
type codeStudioLongAnswer struct {
	ctx        context.Context
	w          http.ResponseWriter
	controller *http.ResponseController
	stall      time.Duration
	waits      atomic.Bool
	stop       func()
}

// newCodeStudioLongAnswer starts to watch ctx. Its owner must call stop before it returns.
func newCodeStudioLongAnswer(ctx context.Context, w http.ResponseWriter, stall time.Duration) *codeStudioLongAnswer {
	a := &codeStudioLongAnswer{ctx: ctx, w: w, controller: http.NewResponseController(w), stall: stall}
	// The wrappers around the connection do not expect two calls at once.
	inner := w
	for wrapper, ok := inner.(interface{ Unwrap() http.ResponseWriter }); ok; wrapper, ok = inner.(interface{ Unwrap() http.ResponseWriter }) {
		inner = wrapper.Unwrap()
	}
	connection := http.NewResponseController(inner)
	done, ended := make(chan struct{}), make(chan struct{})
	go func() {
		defer close(ended)
		select {
		case <-done:
			return
		case <-ctx.Done():
		}
		// A write that begins now ends by itself. One that waits has set its time limit before
		// or sets it in this moment, therefore more than once.
		for {
			select {
			case <-done:
				return
			case <-time.After(codeStudioAccessCheck):
				if a.waits.Load() {
					_ = connection.SetWriteDeadline(time.Now())
				}
			}
		}
	}()
	a.stop = sync.OnceFunc(func() { close(done); <-ended })
	return a
}

func (a *codeStudioLongAnswer) begin() error {
	a.waits.Store(true)
	_ = a.controller.SetWriteDeadline(time.Now().Add(a.stall))
	return a.ctx.Err()
}

func (a *codeStudioLongAnswer) Write(p []byte) (int, error) {
	defer a.waits.Store(false)
	if err := a.begin(); err != nil {
		return 0, err
	}
	return a.w.Write(p)
}

func (a *codeStudioLongAnswer) Flush() error {
	defer a.waits.Store(false)
	if err := a.begin(); err != nil {
		return err
	}
	return a.controller.Flush()
}

// farewell lets a last word through after the end.
func (a *codeStudioLongAnswer) farewell() {
	a.stop()
	if a.ctx.Err() != nil {
		a.ctx, a.stall = context.WithoutCancel(a.ctx), codeStudioAccessFarewell
	}
}
