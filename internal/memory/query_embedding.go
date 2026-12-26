package memory

import (
	"context"
	"errors"
	"strings"
	"time"

	"aurago/internal/embeddings"

	chromem "github.com/philippgille/chromem-go"
	"golang.org/x/sync/singleflight"
)

const (
	// queryEmbeddingTimeout bounds the shared provider call, which no single
	// caller owns.
	queryEmbeddingTimeout = 30 * time.Second
	queryCacheMaxSize     = 200
)

// QueryEmbeddingFunc returns the cached, shared embedding of search queries.
// Document embedding uses GetEmbeddingFunc.
func (cv *ChromemVectorDB) QueryEmbeddingFunc() chromem.EmbeddingFunc {
	return cv.getQueryEmbedding
}

// WarmQueryVectors starts the embedding of queries that are about to be
// searched and does not wait for them. Callers pass a handful of queries;
// equal texts share one request and every request ends by its own time limit.
func (cv *ChromemVectorDB) WarmQueryVectors(ctx context.Context, queries []string) {
	if ctx.Err() != nil || cv.closed.Load() || cv.disabled.Load() || !cv.ready.Load() {
		return
	}
	for _, query := range queries {
		if query == "" {
			continue
		}
		if _, cached := cv.cachedQueryEmbedding(query); cached {
			continue
		}
		cv.startQueryEmbedding(query) // the result channel is buffered
	}
}

// WarmLocalQueryVector prepares one likely query during ranking. Only the
// managed local embedder is eligible. A local-looking URL or provider name
// is insufficient since a compatible endpoint may forward requests.
func (cv *ChromemVectorDB) WarmLocalQueryVector(ctx context.Context, query string) {
	if _, ok := cv.currentEmbedder().(*embeddings.Manager); !ok || query == "" ||
		ctx.Err() != nil || cv.closed.Load() || cv.disabled.Load() || !cv.ready.Load() || cv.indexing.Load() != 0 {
		return
	}
	if _, cached := cv.cachedQueryEmbedding(query); cached || !cv.localQueryWarm.CompareAndSwap(false, true) {
		return
	}
	// Share the normal fingerprint, singleflight, timeout and shutdown path.
	done := cv.startQueryEmbedding(query)
	go func() {
		<-done
		cv.localQueryWarm.Store(false)
	}()
}

// getQueryEmbedding returns a cached embedding for the query string, or computes a new one.
// The cache uses a TTL to avoid stale embeddings. This saves redundant API calls
// when the same query is used across multiple collections. A caller that stops
// waiting leaves the shared request running for the next one.
func (cv *ChromemVectorDB) getQueryEmbedding(ctx context.Context, query string) ([]float32, error) {
	if embedding, ok := cv.cachedQueryEmbedding(query); ok {
		return embedding, nil
	}
	waitCtx, done := limitQueryVectorWait(ctx)
	select {
	case <-waitCtx.Done():
		return nil, done(waitCtx.Err())
	case result := <-cv.startQueryEmbedding(query):
		if err := done(result.Err); err != nil {
			return nil, err
		}
		return cloneFloat32Slice(result.Val.([]float32)), nil
	}
}

// startQueryEmbedding joins or starts the one provider request for query. The
// request stores its own answer, so an answer nobody waits for is not lost.
// Close cancels it and waits for it.
func (cv *ChromemVectorDB) startQueryEmbedding(query string) <-chan singleflight.Result {
	return cv.sfGroup.DoChan(query, func() (val any, err error) {
		// singleflight turns a panic into a process crash. The value is not
		// reported: providers can panic with request data.
		defer func() {
			if recover() != nil {
				val, err = nil, errors.New("query embedding provider panicked")
			}
		}()
		done, err := cv.beginTrackedOperation(&cv.searchWg)
		if err != nil {
			return nil, err
		}
		defer done()
		// An earlier request may have finished since the caller looked.
		if embedding, ok := cv.cachedQueryEmbedding(query); ok {
			return embedding, nil
		}
		ctx, cancel := context.WithTimeout(cv.queryBaseContext(), queryEmbeddingTimeout)
		defer cancel()
		fingerprint := cv.EmbeddingFingerprint()
		embedding, err := cv.embeddingFunc(ctx, query)
		if err != nil {
			return nil, err
		}
		cv.rememberEmbeddingDimension(len(embedding))
		// A vector made while the backend changed belongs to neither model.
		if len(embedding) > 0 && cv.EmbeddingFingerprint() == fingerprint {
			cv.storeQueryEmbedding(query, embedding, fingerprint)
		}
		return embedding, nil
	})
}

func (cv *ChromemVectorDB) queryBaseContext() context.Context {
	if cv.queryCtx != nil {
		return cv.queryCtx
	}
	return context.Background()
}

func (cv *ChromemVectorDB) cachedQueryEmbedding(query string) ([]float32, bool) {
	cv.queryCacheMu.RLock()
	defer cv.queryCacheMu.RUnlock()
	entry, ok := cv.queryCache[query]
	if !ok || time.Since(entry.timestamp) >= cv.queryCacheTTL || entry.fingerprint != cv.EmbeddingFingerprint() {
		return nil, false
	}
	return cloneFloat32Slice(entry.embedding), true
}

func (cv *ChromemVectorDB) storeQueryEmbedding(query string, embedding []float32, fingerprint string) {
	cv.queryCacheMu.Lock()
	defer cv.queryCacheMu.Unlock()
	cv.queryCache[query] = queryCacheEntry{embedding: cloneFloat32Slice(embedding), timestamp: time.Now(), fingerprint: fingerprint}
	if len(cv.queryCache) <= queryCacheMaxSize {
		return
	}
	// First pass: remove expired entries. If none expired, remove the oldest entry
	// to enforce a hard cap and prevent unbounded growth under unique-query load.
	now := time.Now()
	var toDelete []string
	var oldestKey string
	var oldestTime time.Time
	for k, v := range cv.queryCache {
		if now.Sub(v.timestamp) > cv.queryCacheTTL {
			toDelete = append(toDelete, k)
		} else if oldestKey == "" || v.timestamp.Before(oldestTime) {
			oldestKey = k
			oldestTime = v.timestamp
		}
	}
	if len(toDelete) > 0 {
		for _, k := range toDelete {
			delete(cv.queryCache, k)
		}
	} else if oldestKey != "" {
		delete(cv.queryCache, oldestKey)
	}
}

// PreloadCache eagerly computes and caches query embeddings for the given queries.
// This avoids cold-start latency where every new search requires an embedding API call.
// Errors are logged but not returned — preloading is best-effort.
func (cv *ChromemVectorDB) PreloadCache(queries []string) {
	doneSearch, err := cv.beginTrackedOperation(&cv.searchWg)
	if err != nil {
		return
	}
	defer doneSearch()

	if !cv.ready.Load() || cv.disabled.Load() || len(queries) == 0 {
		return
	}
	for _, query := range queries {
		query = strings.TrimSpace(query)
		if query == "" {
			continue
		}
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		_, err := cv.getQueryEmbedding(ctx, query)
		cancel()
		if err != nil {
			cv.logger.Debug("PreloadCache: embedding failed", "error", err)
		}
	}
	cv.logger.Info("Preloaded query embedding cache", "queries", len(queries))
}
