package tools

import (
	"bytes"
	"context"
	"errors"
	"io"
	"net/http"
	"sync/atomic"
	"testing"
	"testing/synctest"

	"aurago/internal/config"
)

func TestGo2RTCThumbnailSharesCapture(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		m := testGo2RTCManager(t, "http://127.0.0.1:1984", "fixture", true)
		frame := go2RTCTestJPEG(80, 40)
		release := make(chan struct{})
		var requests atomic.Int32
		m.client.Transport = roundTripFunc(func(r *http.Request) (*http.Response, error) {
			requests.Add(1)
			select {
			case <-release:
			case <-r.Context().Done():
				return nil, r.Context().Err()
			}
			return &http.Response{StatusCode: 200, Header: http.Header{"Content-Type": {"image/jpeg"}}, Body: io.NopCloser(bytes.NewReader(frame))}, nil
		})
		opts := Go2RTCSnapshotOptions{Width: 640, Height: 360}
		type answer struct {
			result Go2RTCSnapshotResult
			data   []byte
			err    error
		}
		get := func(ctx context.Context, o Go2RTCSnapshotOptions) <-chan answer {
			ch := make(chan answer, 1)
			go func() {
				res, data, err := m.ThumbnailBytes(ctx, "front-door", o)
				ch <- answer{res, data, err}
			}()
			return ch
		}

		ctx, cancel := context.WithCancel(t.Context())
		first := get(ctx, opts)
		synctest.Wait()
		second, third := get(t.Context(), opts), get(t.Context(), opts)
		smaller, cached := opts, opts
		smaller.Width = 40
		cached.CacheSeconds = 5
		small, withCache := get(t.Context(), smaller), get(t.Context(), cached)
		synctest.Wait()
		cancel()
		synctest.Wait()
		close(release)
		if a := <-first; !errors.Is(a.err, context.Canceled) || a.data != nil {
			t.Fatalf("cancelled request returned data or wrong error: %v", a.err)
		}
		for _, ch := range []<-chan answer{second, third, small, withCache} {
			a := <-ch
			if a.err != nil || len(a.data) == 0 || a.result.Revision != m.StreamRevision("front-door") || a.result.Stored || a.result.Cached {
				t.Fatalf("shared capture = %+v, %v", a.result, a.err)
			}
			if bytes.Equal(a.data, frame) != (ch != small) {
				t.Fatal("wrong thumbnail returned or mutable bytes shared")
			}
			a.data[0] = 0
		}
		if requests.Load() != 3 {
			t.Fatalf("got %d upstream requests for three distinct sets of options", requests.Load())
		}
		if a := <-get(t.Context(), cached); a.err != nil || !a.result.Cached || !bytes.Equal(a.data, frame) || requests.Load() != 3 {
			t.Fatalf("expected a cached thumbnail: %+v, %v", a.result, a.err)
		}
		if a := <-get(t.Context(), opts); a.err != nil || a.result.Cached || !bytes.Equal(a.data, frame) || requests.Load() != 4 {
			t.Fatalf("uncached request must start a fresh capture: %+v, %v", a.result, a.err)
		}
	})
}

func TestGo2RTCThumbnailCancellation(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		m := testGo2RTCManager(t, "http://127.0.0.1:1984", "fixture", false)
		cfg := m.Config()
		frame := go2RTCTestJPEG(80, 40)
		var requests, stopped atomic.Int32
		fail := make(chan struct{})
		m.client.Transport = roundTripFunc(func(r *http.Request) (*http.Response, error) {
			switch requests.Add(1) {
			case 1, 2:
				<-r.Context().Done()
				stopped.Add(1)
				return nil, r.Context().Err()
			case 3:
				<-fail
				return nil, errors.New("camera unavailable")
			}
			return &http.Response{StatusCode: 200, Header: http.Header{"Content-Type": {"image/jpeg"}}, Body: io.NopCloser(bytes.NewReader(frame))}, nil
		})
		fetch := func(ctx context.Context) error {
			finish := m.BeginThumbnail("front-door", "")
			_, _, err := m.ThumbnailBytes(ctx, "front-door", Go2RTCSnapshotOptions{})
			finish(err)
			return err
		}
		ctx, cancel := context.WithCancel(t.Context())
		errCh := make(chan error, 1)
		go func() { errCh <- fetch(ctx) }()
		synctest.Wait()
		cancel()
		synctest.Wait()
		if err := <-errCh; !errors.Is(err, context.Canceled) || stopped.Load() != 1 || m.media["front-door"].lastError != "" {
			t.Fatalf("last client leaving must stop capture without marking camera unavailable: %v", err)
		}
		if err := fetch(ctx); !errors.Is(err, context.Canceled) || requests.Load() != 1 {
			t.Fatalf("cancelled request started a capture: %v", err)
		}

		go func() { errCh <- fetch(t.Context()) }()
		synctest.Wait()
		m.syncMediaConfig(config.Go2RTCConfig{})
		m.syncMediaConfig(cfg)
		synctest.Wait()
		if err := <-errCh; err == nil || stopped.Load() != 2 {
			t.Fatalf("old revision did not stop: %v", err)
		}
		for range 2 {
			go func() { errCh <- fetch(t.Context()) }()
		}
		synctest.Wait()
		close(fail)
		if a, b := <-errCh, <-errCh; a == nil || b == nil || requests.Load() != 3 {
			t.Fatal("one failed capture must reach both callers")
		}
		if m.media["front-door"].lastError != "snapshot_unavailable" || m.ConfiguredStreamStatuses()[0].ThumbnailFailures != 2 {
			t.Fatal("thumbnail failures count requests, not upstream captures")
		}
		if err := fetch(t.Context()); err != nil || requests.Load() != 4 || m.ConfiguredStreamStatuses()[0].ThumbnailFailures != 0 || m.media["front-door"].lastError != "" {
			t.Fatalf("replacement capture did not recover: %v", err)
		}
	})
}
