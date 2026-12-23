package memory

import (
	"context"
	"errors"
	"sync/atomic"
	"time"
)

// ErrQueryVectorWait reports that an optional lookup stopped waiting for its
// query vector. The provider call keeps running and its answer is cached.
var ErrQueryVectorWait = errors.New("query vector not ready within the wait limit")

// queryVectorWaitFloor still lets a cached vector through after the deadline,
// because lookups behind the knowledge graph check their context before a cache.
const queryVectorWaitFloor = 50 * time.Millisecond

// QueryVectorWait limits how long the lookups of one stage wait for query
// vectors. The lookups share one deadline, so several slow ones cannot add up.
// Database work and the caller's context are not limited.
type QueryVectorWait struct {
	deadline time.Time
	expired  atomic.Int32
}

type queryVectorWaitKey struct{}

// NewQueryVectorWait starts a wait limit that ends after limit.
func NewQueryVectorWait(limit time.Duration) *QueryVectorWait {
	return &QueryVectorWait{deadline: time.Now().Add(limit)}
}

// Context attaches the limit to ctx as a value. It deliberately sets no
// deadline: ctx.Err() keeps meaning that the caller gave up.
func (w *QueryVectorWait) Context(ctx context.Context) context.Context {
	return context.WithValue(ctx, queryVectorWaitKey{}, w)
}

// Expired returns how many lookups gave up at the limit.
func (w *QueryVectorWait) Expired() int {
	if w == nil {
		return 0
	}
	return int(w.expired.Load())
}

// limitQueryVectorWait returns the context to wait for a query vector with. The
// returned function ends that wait and turns the error of a reached limit into
// ErrQueryVectorWait; every other error is returned unchanged.
func limitQueryVectorWait(ctx context.Context) (context.Context, func(error) error) {
	w, _ := ctx.Value(queryVectorWaitKey{}).(*QueryVectorWait)
	if w == nil {
		return ctx, func(err error) error { return err }
	}
	deadline := w.deadline
	if floor := time.Now().Add(queryVectorWaitFloor); floor.After(deadline) {
		deadline = floor
	}
	waitCtx, cancel := context.WithDeadline(ctx, deadline)
	return waitCtx, func(err error) error {
		expired := errors.Is(err, context.DeadlineExceeded) && errors.Is(waitCtx.Err(), context.DeadlineExceeded) && ctx.Err() == nil
		cancel()
		if expired {
			w.expired.Add(1)
			return ErrQueryVectorWait
		}
		return err
	}
}
