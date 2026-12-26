package server

import (
	"context"
	"net/http"
	"strings"
	"sync"
	"time"
)

// A request can work for minutes. When a setting, a logout or a revoked token ends that work,
// it fails in many ways: a signal, a lost connection, a time limit, an empty output. The page
// is still there and has to hear the one real cause, whatever the work itself says.

// codeStudioRequest is what the server knows of a request while a handler works on it.
type codeStudioRequest struct {
	page context.Context // ends when the page leaves
	// itself is for a handler that ends its work with the access without help. The context of
	// its request ends with the page only.
	itself bool

	mu      sync.Mutex        // never held while it asks for a setting: whoever changes one calls end
	access  *codeStudioAccess // what a gate has admitted it with
	ended   bool              // the server has ended work of it
	changes bool              // it is there to change files or a repository
	reached bool              // it has got as far as the workspace
}

type codeStudioRequestKey struct{}

func codeStudioRequestOf(ctx context.Context) *codeStudioRequest {
	q, _ := ctx.Value(codeStudioRequestKey{}).(*codeStudioRequest)
	return q
}

// codeStudioAnswer is the writer of a request. The functions that answer with an error ask it
// for the cause.
type codeStudioAnswer struct {
	http.ResponseWriter
	request *codeStudioRequest
}

func (a *codeStudioAnswer) Unwrap() http.ResponseWriter { return a.ResponseWriter }

// codeStudioRoute is every route of Code Studio but the sockets, which have their own end, and
// the pages behind a token. The work of a handler ends with the access that a gate has granted.
func codeStudioRoute(handle http.HandlerFunc) http.HandlerFunc {
	return codeStudioRouteWith(handle, false)
}

// codeStudioLongReading is codeStudioRoute for a handler that ends itself, see
// beginCodeStudioReading.
func codeStudioLongReading(handle http.HandlerFunc) http.HandlerFunc {
	return codeStudioRouteWith(handle, true)
}

func codeStudioRouteWith(handle http.HandlerFunc, itself bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		page, done := context.WithCancel(r.Context())
		defer done()
		q := &codeStudioRequest{page: page, itself: itself}
		handle(&codeStudioAnswer{ResponseWriter: w, request: q}, r.WithContext(context.WithValue(page, codeStudioRequestKey{}, q)))
	}
}

// admitCodeStudioRequest notes what a gate has allowed. From here on the context of r ends with
// the access.
func (s *Server) admitCodeStudioRequest(r *http.Request, op desktopOperation) {
	q := codeStudioRequestOf(r.Context())
	if q == nil || op == desktopStop {
		return
	}
	access := s.codeStudioAccessOf(r, codeStudioLocalWorkspaceID)
	access.nowhere, access.reads = true, op == desktopRead
	if refused := access.refusal(); refused != nil && refused.Code == "desktop_disabled" {
		return // the handler says this itself, in its place
	}
	q.mu.Lock()
	known := q.access != nil
	if !known {
		q.access, q.changes = access, op != desktopRead
	}
	q.mu.Unlock()
	if !known && !q.itself {
		ctx, _ := holdCodeStudioWork(r.Context(), q.refusal) // ends with the request
		*r = *r.WithContext(ctx)
	}
}

// refusal returns why the request would not be admitted any more.
func (q *codeStudioRequest) refusal() *codeStudioRemoteError {
	q.mu.Lock()
	access := q.access
	q.mu.Unlock()
	return access.refusal()
}

// reach notes that the request works in a workspace from here on. A remote one needs an
// administrator, the container needs Docker.
func (q *codeStudioRequest) reach(remote bool) {
	if q == nil {
		return
	}
	q.mu.Lock()
	admitted, reached := q.access, q.reached
	q.mu.Unlock()
	if admitted == nil || reached {
		return
	}
	access := *admitted
	access.nowhere, access.remote = false, remote
	// Without Docker the container says so itself, and some requests can do without it.
	if refused := access.refusal(); refused != nil && strings.HasPrefix(refused.Code, "docker_") {
		return
	}
	q.mu.Lock()
	defer q.mu.Unlock()
	q.access, q.reached = &access, true
}

// changesNothing is for a request that has only looked so far, although it is there to change
// something. It returns the function that takes this back.
func (q *codeStudioRequest) changesNothing() (begin func()) {
	if q == nil {
		return func() {}
	}
	set := func(changes bool) {
		q.mu.Lock()
		defer q.mu.Unlock()
		q.changes = changes
	}
	set(false)
	return func() { set(true) }
}

// end notes that the server ends work of the request. It comes before that end, so that the
// answer knows.
func (q *codeStudioRequest) end() {
	if q == nil {
		return
	}
	q.mu.Lock()
	defer q.mu.Unlock()
	q.ended = true
}

// cause returns the answer for work that has failed with e. When the request would not be
// admitted any more, or the server has ended it, that is the cause, and nothing else is.
func (q *codeStudioRequest) cause(e *codeStudioRemoteError) *codeStudioRemoteError {
	q.mu.Lock()
	access, ended, changed := q.access, q.ended, q.changes && q.reached
	q.mu.Unlock()
	if access == nil {
		return e
	}
	why := access.interruption()
	if why.Code == codeStudioInterrupted && !ended {
		return e
	}
	if left, ok := e.Fields["left"]; ok && why.Code != e.Code {
		why = why.with("left", left) // it is there, whatever the cause is
	} else if why.Code == e.Code {
		why = e // it can have more to say
	}
	if changed {
		why = why.with("may_have_changed", true)
	}
	return why
}

// codeStudioCause is the cause of the request that w belongs to.
func codeStudioCause(w http.ResponseWriter, e *codeStudioRemoteError) *codeStudioRemoteError {
	if answer, ok := w.(*codeStudioAnswer); ok {
		return answer.request.cause(e)
	}
	return e
}

var errCodeStudioInterrupted = &codeStudioRemoteError{Status: http.StatusServiceUnavailable, Code: codeStudioInterrupted, Message: "The request was interrupted. It can be repeated."}

// codeStudioEndedWork returns why the work of a request with this context has ended.
func codeStudioEndedWork(ctx context.Context) *codeStudioRemoteError {
	if q := codeStudioRequestOf(ctx); q != nil {
		return q.cause(errCodeStudioInterrupted)
	}
	return errCodeStudioInterrupted
}

// toTheEnd returns the context for a step of a request that must not stop halfway: neither the
// page nor its login ends it, only a setting. Its owner must call done.
func (h codeStudioHandlers) toTheEnd(r *http.Request) (ctx context.Context, done context.CancelFunc, err error) {
	if why := codeStudioEndedWork(r.Context()); r.Context().Err() != nil || why.Code != codeStudioInterrupted {
		return nil, nil, why // it does not begin without its login
	}
	ctx, admitted, err := h.server.beginDesktopOperation(withCodeStudioWork(context.WithoutCancel(r.Context())), desktopWrite)
	if err != nil {
		return nil, nil, codeStudioEndedWork(r.Context())
	}
	q := codeStudioRequestOf(ctx)
	if q == nil {
		return ctx, admitted, nil
	}
	q.mu.Lock()
	known := q.access != nil
	q.mu.Unlock()
	if !known { // the desktop was off when the gate looked, and may be on again
		admitted()
		access := h.server.codeStudioAccessOf(r, codeStudioLocalWorkspaceID)
		access.nowhere = true
		return nil, nil, access.interruption()
	}
	ctx, leave := holdCodeStudioWork(ctx, func() *codeStudioRemoteError {
		q.mu.Lock()
		access := *q.access // the request can reach its workspace meanwhile
		q.mu.Unlock()
		access.nobody = true
		return access.refusal()
	})
	return ctx, func() { leave(); admitted() }, nil
}

// holdCodeStudioWork returns a context that ends with the first refusal, which is its cause.
// Its owner must call leave, unless parent ends anyway.
func holdCodeStudioWork(parent context.Context, refusal func() *codeStudioRemoteError) (ctx context.Context, leave context.CancelFunc) {
	ctx, end := context.WithCancelCause(parent)
	go func() {
		ticker := time.NewTicker(codeStudioAccessCheck)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				if refused := refusal(); refused != nil {
					codeStudioRequestOf(ctx).end()
					end(refused)
					return
				}
			}
		}
	}()
	return ctx, func() { end(nil) }
}
