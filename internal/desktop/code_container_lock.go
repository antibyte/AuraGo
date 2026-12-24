package desktop

import (
	"context"
	"time"

	"golang.org/x/sync/semaphore"
)

// codeContainerPatience is how long a request waits while the container starts, stops or is
// renewed. Somebody looks at a page meanwhile, so after that it hears what is going on.
const codeContainerPatience = 10 * time.Second

const codeContainerReaders = 1 << 30

// codeContainerLock admits many who read or one who changes something, in the order in
// which they come. Unlike a sync.RWMutex it does not keep whoever has left.
type codeContainerLock struct{ places *semaphore.Weighted }

func newCodeContainerLock() codeContainerLock {
	return codeContainerLock{semaphore.NewWeighted(codeContainerReaders)}
}

// read waits until ctx ends, and no longer than patience unless that is 0. After that the
// error is a CodeContainerNotReadyError.
func (l codeContainerLock) read(ctx context.Context, patience time.Duration) (unlock func(), err error) {
	return l.take(ctx, 1, patience)
}

func (l codeContainerLock) change(ctx context.Context, patience time.Duration) (unlock func(), err error) {
	return l.take(ctx, codeContainerReaders, patience)
}

func (l codeContainerLock) tryRead() (unlock func(), free bool) {
	return func() { l.places.Release(1) }, l.places.TryAcquire(1)
}

func (l codeContainerLock) take(ctx context.Context, places int64, patience time.Duration) (func(), error) {
	waiting, cancel := withPatience(ctx, patience)
	defer cancel()
	if l.places.Acquire(waiting, places) != nil {
		return nil, codeContainerWaited(ctx)
	}
	return func() { l.places.Release(places) }, nil
}

func withPatience(ctx context.Context, patience time.Duration) (context.Context, context.CancelFunc) {
	if patience == 0 {
		return ctx, func() {}
	}
	return context.WithTimeout(ctx, patience)
}

// codeContainerWaited says why the waiting of a request has ended.
func codeContainerWaited(ctx context.Context) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	return &CodeContainerNotReadyError{Reason: CodeContainerBusy}
}
