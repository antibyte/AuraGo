package desktop

import (
	"context"
	"errors"
	"testing"
	"time"
)

// A page that has left must not go on waiting for the container.
func TestWaitingForTheContainerEndsWithTheRequest(t *testing.T) {
	svc, docker, _ := runningCodeUpdateService(t)
	docker.images[defaultCodeContainerImage] = codeUpdateNewImage
	ending, end := make(chan struct{}), make(chan struct{})
	docker.before["stop old"] = func() {
		close(ending)
		<-end
	}
	updated := make(chan error, 1)
	go func() {
		_, err := svc.Update(t.Context(), func(string) {})
		updated <- err
	}()
	<-ending
	for name, ask := range map[string]func(context.Context) error{
		"a change": func(ctx context.Context) error { _, err := svc.EnsureContainer(ctx); return err },
		"the ports": func(ctx context.Context) error {
			svc.setState(StateStopped) // so that it has to look
			_, err := svc.ContainerID(ctx)
			return err
		},
		"a stop": svc.Stop,
	} {
		ctx, cancel := context.WithCancel(t.Context())
		answered := make(chan error, 1)
		go func() { answered <- ask(ctx) }()
		time.AfterFunc(50*time.Millisecond, cancel)
		select {
		case err := <-answered:
			if !errors.Is(err, context.Canceled) {
				t.Errorf("%s: %v", name, err)
			}
		case <-time.After(3 * time.Second):
			t.Errorf("%s waits although nobody listens any more", name)
		}
	}
	close(end)
	if err := <-updated; err != nil {
		t.Error(err)
	}
}
