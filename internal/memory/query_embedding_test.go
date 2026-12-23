package memory

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"aurago/internal/config"

	chromem "github.com/philippgille/chromem-go"
)

// heldEmbedding answers every query once release is closed and counts the calls.
type heldEmbedding struct {
	release chan struct{}
	once    sync.Once
	calls   atomic.Int32
	started chan string
}

func newHeldEmbedding(t *testing.T) *heldEmbedding {
	h := &heldEmbedding{release: make(chan struct{}), started: make(chan string, 16)}
	t.Cleanup(h.free)
	return h
}

func (h *heldEmbedding) free() { h.once.Do(func() { close(h.release) }) }

func (h *heldEmbedding) embed(ctx context.Context, query string) ([]float32, error) {
	h.calls.Add(1)
	h.started <- query
	select {
	case <-h.release:
		return []float32{1, 0, 0}, nil
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

func awaitCachedQuery(t *testing.T, cv *ChromemVectorDB, query string) {
	t.Helper()
	deadline := time.Now().Add(10 * time.Second)
	for {
		if _, ok := cv.cachedQueryEmbedding(query); ok {
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("no cached vector for %q", query)
		}
		time.Sleep(time.Millisecond)
	}
}

func TestLateQueryEmbeddingIsCached(t *testing.T) {
	provider := newHeldEmbedding(t)
	cv := newTestChromemVectorDB(t, provider.embed)

	cancelled, cancel := context.WithCancel(context.Background())
	cancel()
	abandoned := NewQueryVectorWait(time.Minute)
	if _, err := cv.getQueryEmbedding(abandoned.Context(cancelled), "late"); !errors.Is(err, context.Canceled) {
		t.Fatalf("cancelled caller error = %v, want context canceled", err)
	}
	if abandoned.Expired() != 0 {
		t.Fatal("a cancelled caller counted as a reached limit")
	}

	wait := NewQueryVectorWait(100 * time.Millisecond)
	ctx := wait.Context(context.Background())
	if _, ok := ctx.Deadline(); ok {
		t.Fatal("the wait limit must not be a deadline on the caller's context")
	}
	if _, err := cv.getQueryEmbedding(ctx, "late"); !errors.Is(err, ErrQueryVectorWait) {
		t.Fatalf("error at the limit = %v, want ErrQueryVectorWait", err)
	}
	if wait.Expired() != 1 || ctx.Err() != nil {
		t.Fatalf("expired = %d, ctx error = %v", wait.Expired(), ctx.Err())
	}

	provider.free()
	awaitCachedQuery(t, cv, "late")
	// Past its deadline the stage still takes a vector that is there.
	if vector, err := cv.getQueryEmbedding(ctx, "late"); err != nil || len(vector) != 3 {
		t.Fatalf("cached vector = %v, %v", vector, err)
	}
	if got := provider.calls.Load(); got != 1 {
		t.Fatalf("provider calls = %d, want 1", got)
	}

	cv.WarmQueryVectors(context.Background(), []string{"warm", "warm", "", "late"})
	awaitCachedQuery(t, cv, "warm")
	cv.WarmQueryVectors(cancelled, []string{"never"})
	if got := provider.calls.Load(); got != 2 {
		t.Fatalf("provider calls after warming = %d, want 2", got)
	}
	var nilWait *QueryVectorWait
	if nilWait.Expired() != 0 {
		t.Fatal("nil wait reports expired lookups")
	}
}

func TestQueryEmbeddingNotCachedAcrossBackendChange(t *testing.T) {
	var cv *ChromemVectorDB
	var calls atomic.Int32
	var change atomic.Bool
	change.Store(true)
	cv = newTestChromemVectorDB(t, func(context.Context, string) ([]float32, error) {
		calls.Add(1)
		if change.Swap(false) {
			cv.embeddingFingerprint = "test|other|3"
		}
		return []float32{1, 0, 0}, nil
	})
	for range 2 {
		if _, err := cv.getQueryEmbedding(t.Context(), "model"); err != nil {
			t.Fatal(err)
		}
	}
	if got := calls.Load(); got != 2 {
		t.Fatalf("provider calls = %d, want 2: the first vector belongs to neither backend", got)
	}
	// The second vector is cached; a later change of the backend hides it.
	if _, ok := cv.cachedQueryEmbedding("model"); !ok {
		t.Fatal("stable backend's vector was not cached")
	}
	cv.embeddingFingerprint = "test|third|3"
	if _, ok := cv.cachedQueryEmbedding("model"); ok {
		t.Fatal("vector of another backend served from the cache")
	}
}

func TestQueryEmbeddingPanicBecomesError(t *testing.T) {
	cv := newTestChromemVectorDB(t, func(context.Context, string) ([]float32, error) {
		panic("secret request data")
	})
	_, err := cv.getQueryEmbedding(t.Context(), "boom")
	if err == nil || strings.Contains(err.Error(), "secret") {
		t.Fatalf("error = %v, want a panic report without the value", err)
	}
}

func TestVectorDBCloseEndsDetachedQueryEmbedding(t *testing.T) {
	hanging := make(chan struct{}, 1)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		if strings.Contains(string(body), "hanging") {
			hanging <- struct{}{}
			<-r.Context().Done()
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{"data": []any{map[string]any{"index": 0, "embedding": []float32{1, 0, 0}}}})
	}))
	t.Cleanup(server.Close)
	cfg := &config.Config{}
	cfg.Directories.VectorDBDir = filepath.Join(t.TempDir(), "vectors")
	cfg.Embeddings.Provider, cfg.Embeddings.BaseURL, cfg.Embeddings.Model = "external", server.URL+"/v1", "fixture"
	cv, err := NewChromemVectorDB(cfg, slog.New(slog.NewTextHandler(io.Discard, nil)))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = cv.Close() })
	deadline := time.Now().Add(30 * time.Second)
	for !cv.IsReady() && time.Now().Before(deadline) {
		time.Sleep(time.Millisecond)
	}
	if !cv.IsReady() || cv.IsDisabled() {
		t.Fatal("fixture embedding pipeline unavailable")
	}

	cv.WarmQueryVectors(t.Context(), []string{"hanging"})
	select {
	case <-hanging:
	case <-time.After(10 * time.Second):
		t.Fatal("warming did not reach the provider")
	}
	// Close waits at most vectorDBCloseWait and then reports an error.
	started := time.Now()
	if err := cv.Close(); err != nil {
		t.Fatalf("Close: %v", err)
	}
	if elapsed := time.Since(started); elapsed >= vectorDBCloseWait {
		t.Fatalf("Close took %s", elapsed)
	}
}

func TestGraphQueriesShareLongTermQueryVector(t *testing.T) {
	provider := newHeldEmbedding(t)
	cv := newTestChromemVectorDB(t, provider.embed)
	kg, err := NewKnowledgeGraph(":memory:", "", slog.New(slog.NewTextHandler(io.Discard, nil)))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = kg.Close() })
	if kg.NeedsQueryVector("shared query") {
		t.Fatal("a graph without index needs no query vector")
	}
	documents := func(context.Context, string) ([]float32, error) { return []float32{1, 0, 0}, nil }
	if err := kg.EnableSemanticSearchSharedWithQueries(chromem.NewDB(), documents, cv.QueryEmbeddingFunc(), nil); err != nil {
		t.Fatal(err)
	}
	if !kg.NeedsQueryVector("shared query") || kg.NeedsQueryVector("*") {
		t.Fatal("NeedsQueryVector does not follow the index and the query")
	}

	fromStore := make(chan error, 1)
	go func() {
		_, err := cv.getQueryEmbedding(context.Background(), "shared query")
		fromStore <- err
	}()
	<-provider.started
	fromGraph := make(chan error, 1)
	go func() {
		_, err := kg.getSemanticQueryEmbeddingContext(context.Background(), "shared query")
		fromGraph <- err
	}()

	// The last graph waiter leaving ends only the graph's wait.
	ctx, cancel := context.WithCancel(context.Background())
	left := make(chan error, 1)
	go func() {
		_, err := kg.getSemanticQueryEmbeddingContext(ctx, "abandoned query")
		left <- err
	}()
	<-provider.started
	cancel()
	if err := <-left; !errors.Is(err, context.Canceled) {
		t.Fatalf("abandoned graph query error = %v", err)
	}

	// Stuck lookups of one stage share one deadline.
	const limit = 2 * time.Second
	wait := NewQueryVectorWait(limit)
	waitCtx := wait.Context(context.Background())
	started := time.Now()
	for _, query := range []string{"stuck one", "stuck two"} {
		if _, err := cv.getQueryEmbedding(waitCtx, query); !errors.Is(err, ErrQueryVectorWait) {
			t.Fatalf("store lookup error = %v", err)
		}
		if _, err := kg.getSemanticQueryEmbeddingContext(waitCtx, query+" graph"); !errors.Is(err, ErrQueryVectorWait) {
			t.Fatalf("graph lookup error = %v", err)
		}
	}
	if elapsed := time.Since(started); elapsed >= 3*limit {
		t.Fatalf("four stuck lookups waited %s, want about one limit of %s", elapsed, limit)
	}
	if wait.Expired() != 4 {
		t.Fatalf("lookups over the limit = %d, want 4", wait.Expired())
	}

	provider.free()
	for _, result := range []chan error{fromStore, fromGraph} {
		if err := <-result; err != nil {
			t.Fatal(err)
		}
	}
	awaitCachedQuery(t, cv, "abandoned query")
	before := provider.calls.Load()
	if _, err := kg.getSemanticQueryEmbeddingContext(t.Context(), "abandoned query"); err != nil {
		t.Fatal(err)
	}
	// shared, abandoned and the four stuck queries: one call each.
	if got := provider.calls.Load(); got != before || got != 6 {
		t.Fatalf("provider calls = %d (before the repeat %d), want 6", got, before)
	}
}
