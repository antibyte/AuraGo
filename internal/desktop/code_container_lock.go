package desktop

import (
	"context"
	"time"
)

// codeContainerPatience is how long a request waits while the container starts, stops or is
// renewed. Somebody looks at a page meanwhile, so after that it hears what is going on.
const codeContainerPatience = 10 * time.Second

// codeContainerReaders is the size of the lifecycle lock, which admits many who read or one
// who changes something, in the order in which they come. Unlike a sync.RWMutex it does not
// keep whoever has left.
const codeContainerReaders = 1 << 30

// read waits until ctx ends, and no longer than patience unless that is 0. After that the
// error is a CodeContainerNotReadyError.
func (s *CodeContainerService) read(ctx context.Context, patience time.Duration) (unlock func(), err error) {
	return s.enter(ctx, 1, patience)
}

func (s *CodeContainerService) change(ctx context.Context, patience time.Duration) (unlock func(), err error) {
	leave, err := s.enter(ctx, codeContainerReaders, patience)
	if err != nil {
		return nil, err
	}
	return func() {
		if !s.HasLetGo() {
			s.fresh = "" // from here on somebody can use it
		}
		leave()
	}, nil
}

func (s *CodeContainerService) enter(ctx context.Context, places int64, patience time.Duration) (func(), error) {
	s.asked.Store(true)
	waiting, cancel := withPatience(ctx, patience)
	defer cancel()
	waiting, done := s.whileInCharge(waiting)
	defer done()
	// The container of an earlier service has the same name, so that one ends first.
	if s.ends.wait(waiting, s.place()) != nil || s.lifecycle.Acquire(waiting, places) != nil {
		return nil, codeContainerWaited(ctx)
	}
	if s.HasLetGo() {
		s.lifecycle.Release(places)
		return nil, codeContainerWaited(ctx)
	}
	return func() { s.lifecycle.Release(places) }, nil
}

// tryRead does not wait at all.
func (s *CodeContainerService) tryRead() (unlock func(), free bool) {
	s.asked.Store(true)
	return func() { s.lifecycle.Release(1) }, !s.isEnding() && s.lifecycle.TryAcquire(1)
}

// isEnding reports whether this container or the one of an earlier service is on its way out.
func (s *CodeContainerService) isEnding() bool { return s.HasLetGo() || s.ends.pending(s.place()) }

func (s *CodeContainerService) place() string {
	return containerPlace(s.cfg.DockerHost, codeContainerName)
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
