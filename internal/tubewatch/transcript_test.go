package tubewatch

import (
	"context"
	"errors"
	"testing"
	"time"
)

var chainTestDetected = time.Date(2026, 11, 29, 10, 0, 0, 0, time.UTC)

// chainFakeSource returns errs in order (the last one repeats); nil or an empty list means success.
type chainFakeSource struct {
	name  string
	avail bool
	errs  []error
	calls int
}

func (f *chainFakeSource) Name() string                   { return f.name }
func (f *chainFakeSource) Available(context.Context) bool { return f.avail }
func (f *chainFakeSource) Fetch(context.Context, Video, Settings) (Transcript, error) {
	f.calls++
	if len(f.errs) > 0 {
		err := f.errs[0]
		if len(f.errs) > 1 {
			f.errs = f.errs[1:]
		}
		if err != nil {
			return Transcript{}, err
		}
	}
	return Transcript{Text: "text from " + f.name}, nil
}

func TestTubeWatchChainCaptionWaitsThenFallback(t *testing.T) {
	ctx, v := context.Background(), Video{ID: "AAAAAAAAAAA", DetectedAt: chainTestDetected}
	caps := &chainFakeSource{name: "captions", avail: true, errs: []error{ErrNotYetAvailable}}
	yep := &chainFakeSource{name: "yepapi", avail: true}
	stt := &chainFakeSource{name: "stt", avail: true}
	sources := []TranscriptSource{caps, yep, stt}
	r := runTranscriptChain(ctx, sources, v, Settings{}, 0, chainTestDetected.Add(30*time.Minute))
	if r.Found || r.Tries != 1 || !r.RetryAt.Equal(chainTestDetected.Add(2*time.Hour)) || yep.calls != 0 {
		t.Fatalf("round 1: %+v yep=%d", r, yep.calls)
	}
	r = runTranscriptChain(ctx, sources, v, Settings{}, 1, chainTestDetected.Add(2*time.Hour))
	if r.Found || r.Tries != 2 || !r.RetryAt.Equal(chainTestDetected.Add(6*time.Hour)) {
		t.Fatalf("round 2: %+v", r)
	}
	r = runTranscriptChain(ctx, sources, v, Settings{}, 2, chainTestDetected.Add(6*time.Hour))
	if !r.Found || r.Transcript.Source != "yepapi" || r.Tries != 3 || stt.calls != 0 {
		t.Fatalf("round 3: %+v stt=%d", r, stt.calls)
	}
	fresh := &chainFakeSource{name: "captions", avail: true}
	r = runTranscriptChain(ctx, []TranscriptSource{fresh, yep}, v, Settings{}, 0, chainTestDetected.Add(30*time.Minute))
	if !r.Found || r.Transcript.Source != "captions" || yep.calls != 1 {
		t.Fatalf("captions first: %+v yep=%d", r, yep.calls)
	}
}

func TestTubeWatchChainYepAPIWaitsWithoutYtDlpAndSTTGate(t *testing.T) {
	ctx, v := context.Background(), Video{ID: "AAAAAAAAAAA", DetectedAt: chainTestDetected}
	caps := &chainFakeSource{name: "captions", avail: false}
	yep := &chainFakeSource{name: "yepapi", avail: true, errs: []error{ErrNotYetAvailable}}
	stt := &chainFakeSource{name: "stt", avail: true}
	sources := []TranscriptSource{caps, yep, stt}
	r := runTranscriptChain(ctx, sources, v, Settings{STTFallback: true}, 0, chainTestDetected.Add(30*time.Minute))
	if r.Found || r.Tries != 1 || r.RetryAt.IsZero() || stt.calls != 0 {
		t.Fatalf("yepapi must be the wait source: %+v stt=%d", r, stt.calls)
	}
	r = runTranscriptChain(ctx, sources, v, Settings{STTFallback: false}, 2, chainTestDetected.Add(6*time.Hour))
	if r.Found || r.State != JobNoTranscript || r.Reason != "no_captions" || stt.calls != 0 {
		t.Fatalf("STT off: %+v stt=%d", r, stt.calls)
	}
	r = runTranscriptChain(ctx, sources, v, Settings{STTFallback: true}, 2, chainTestDetected.Add(6*time.Hour))
	if !r.Found || r.Transcript.Source != "stt" {
		t.Fatalf("STT on: %+v", r)
	}
	r = runTranscriptChain(ctx, []TranscriptSource{caps}, v, Settings{}, 0, chainTestDetected.Add(30*time.Minute))
	if r.State != JobSkipped || r.Reason != "disabled" {
		t.Fatalf("no source: %+v", r)
	}
}

func TestTubeWatchChainUpcomingPremiere(t *testing.T) {
	ctx, v := context.Background(), Video{ID: "AAAAAAAAAAA", DetectedAt: chainTestDetected}
	caps := &chainFakeSource{name: "captions", avail: true, errs: []error{ErrUpcoming}}
	src := []TranscriptSource{caps}
	r := runTranscriptChain(ctx, src, v, Settings{}, 0, chainTestDetected.Add(time.Hour))
	if r.Found || r.Tries != 0 || !r.RetryAt.Equal(chainTestDetected.Add(2*time.Hour)) {
		t.Fatalf("hourly re-check: %+v", r)
	}
	r = runTranscriptChain(ctx, src, v, Settings{}, 0, chainTestDetected.Add(47*time.Hour+30*time.Minute))
	if !r.RetryAt.Equal(chainTestDetected.Add(48 * time.Hour)) {
		t.Fatalf("last re-check: %+v", r)
	}
	r = runTranscriptChain(ctx, src, v, Settings{}, 0, chainTestDetected.Add(48*time.Hour))
	if r.State != JobSkipped || r.Reason != "not_published" || !r.RetryAt.IsZero() {
		t.Fatalf("after 48 h: %+v", r)
	}
	if !errors.Is(ErrUpcoming, ErrNotYetAvailable) {
		t.Fatal("ErrUpcoming must wrap ErrNotYetAvailable")
	}
}
