package desktop

import (
	"context"
	"sync"
)

// ContainerEnds are the containers that desktop services have let go of and that still
// have to stop. They do that in the background, because Docker can take its time, and
// whoever saves a setting or opens the desktop must not wait for it. A Docker host has one
// container of each name, so the next service leaves a name alone until nothing ends there
// any more. All services of a server share one value; the zero value is ready.
type ContainerEnds struct {
	mu   sync.Mutex
	open map[string]chan struct{} // by containerPlace, closed when the last one has ended
}

// containerPlace is where only one container can be.
func containerPlace(dockerHost, name string) string { return name + " on " + dockerHost }

// begin runs end in the background, after everything that already ends in the same place.
func (e *ContainerEnds) begin(place string, end func()) {
	ended := make(chan struct{})
	e.mu.Lock()
	defer e.mu.Unlock()
	before := e.open[place]
	if e.open == nil {
		e.open = map[string]chan struct{}{}
	}
	e.open[place] = ended
	go func() {
		defer func() {
			e.mu.Lock()
			if e.open[place] == ended {
				delete(e.open, place)
			}
			e.mu.Unlock()
			close(ended)
		}()
		if before != nil {
			<-before
		}
		end()
	}()
}

func (e *ContainerEnds) pending(place string) bool {
	e.mu.Lock()
	defer e.mu.Unlock()
	return e.open[place] != nil
}

// wait returns when nothing ends in this place any more, or with the error of ctx.
func (e *ContainerEnds) wait(ctx context.Context, place string) error {
	return e.waitFor(ctx, func() chan struct{} { return e.open[place] })
}

// Wait is for the shutdown, which must not leave before the containers have stopped.
func (e *ContainerEnds) Wait(ctx context.Context) error {
	return e.waitFor(ctx, func() chan struct{} {
		for _, ended := range e.open {
			return ended
		}
		return nil
	})
}

func (e *ContainerEnds) waitFor(ctx context.Context, next func() chan struct{}) error {
	for {
		e.mu.Lock()
		ended := next()
		e.mu.Unlock()
		if ended == nil {
			return nil
		}
		select {
		case <-ended:
		case <-ctx.Done():
			return ctx.Err()
		}
	}
}
