package memory

import (
	"context"
	"sync/atomic"
	"testing"
	"time"

	"aurago/internal/embeddings"
)

func TestWarmLocalQueryVectorGatesAndShares(t *testing.T) {
	var calls atomic.Int32
	started, release := make(chan struct{}, 4), make(chan struct{})
	cv := &ChromemVectorDB{queryCache: make(map[string]queryCacheEntry), queryCacheTTL: time.Minute,
		embeddingFunc: func(ctx context.Context, q string) ([]float32, error) {
			calls.Add(1)
			started <- struct{}{}
			select {
			case <-release:
				return []float32{1, 0}, nil
			case <-ctx.Done():
				return nil, ctx.Err()
			}
		},
	}
	cv.ready.Store(true)
	ctx := t.Context()
	cv.WarmLocalQueryVector(ctx, "remote")
	if cv.localQueryWarm.Load() {
		t.Fatal("remote backend accepted speculative work")
	}
	cv.embedder = &embeddings.Manager{}
	cancelled, stop := context.WithCancel(ctx)
	stop()
	cv.WarmLocalQueryVector(cancelled, "cancelled")
	cv.indexing.Store(1)
	cv.WarmLocalQueryVector(ctx, "busy")
	cv.indexing.Store(0)
	if cv.localQueryWarm.Load() {
		t.Fatal("cancelled or busy warmup")
	}
	cv.WarmLocalQueryVector(ctx, "first")
	select {
	case <-started:
	case <-time.After(5 * time.Second):
		close(release)
		t.Fatal("no local embedding")
	}
	cv.WarmLocalQueryVector(ctx, "second")
	close(release)
	if _, err := cv.getQueryEmbedding(ctx, "first"); err != nil {
		t.Fatal(err)
	}
	deadline := time.Now().Add(5 * time.Second)
	for cv.localQueryWarm.Load() && time.Now().Before(deadline) {
		time.Sleep(time.Millisecond)
	}
	cv.searchWg.Wait()
	if cv.localQueryWarm.Load() || calls.Load() != 1 {
		t.Fatalf("expected one shared vector, got %d calls", calls.Load())
	}
	if _, hit := cv.cachedQueryEmbedding("second"); hit {
		t.Fatal("queued speculative work against a busy store")
	}
}
