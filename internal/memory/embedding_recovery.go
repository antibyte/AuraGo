package memory

import (
	"context"
	"math/rand/v2"
	"os"
	"path/filepath"
	"sync"
	"time"
)

// embeddingRecoveryPause is the pause before the recovery check with the given
// number, counted from zero. It grows to about ten minutes plus jitter, so
// instances do not check in lockstep. Tests replace it.
var embeddingRecoveryPause = func(attempt int) time.Duration {
	steps := []time.Duration{30 * time.Second, time.Minute, 2 * time.Minute, 5 * time.Minute}
	if attempt < len(steps) {
		return steps[attempt]
	}
	return 10*time.Minute + rand.N(time.Minute)
}

// embeddingRecoveryTimeout bounds the provider call of one recovery check.
const embeddingRecoveryTimeout = 60 * time.Second

// embeddingRecovery is the state of the background checks after a failed start.
type embeddingRecovery struct {
	mu        sync.Mutex
	pending   bool
	recovered bool
	hooks     []func()
}

// IsClosed reports whether Close has started.
func (cv *ChromemVectorDB) IsClosed() bool {
	return cv.closed.Load()
}

// RecoveryPending reports that long-term memory is off but still being checked,
// so it can switch itself on again. It is false for deliberate states such as
// disabled embeddings or a paused corpus.
func (cv *ChromemVectorDB) RecoveryPending() bool {
	cv.recovery.mu.Lock()
	defer cv.recovery.mu.Unlock()
	return cv.recovery.pending
}

// OnRecovered registers work that was skipped because long-term memory was off
// at startup. fn runs once, in its own goroutine, after a successful recovery, or
// at once when recovery already happened. It never runs after a normal start or
// after Close. Close waits for it.
func (cv *ChromemVectorDB) OnRecovered(fn func()) {
	if fn == nil {
		return
	}
	cv.recovery.mu.Lock()
	if !cv.recovery.recovered {
		cv.recovery.hooks = append(cv.recovery.hooks, fn)
		cv.recovery.mu.Unlock()
		return
	}
	cv.recovery.mu.Unlock()
	cv.runRecoveryHook(fn)
}

func (cv *ChromemVectorDB) runRecoveryHook(fn func()) {
	done, err := cv.beginTrackedOperation(&cv.indexingWg)
	if err != nil {
		return
	}
	go func() {
		defer done()
		fn()
	}()
}

// IndexStartupSourcesAsync indexes the shipped tool guides and documentation.
// Both compare content hashes, so calling it again only does missing work.
func (cv *ChromemVectorDB) IndexStartupSourcesAsync(promptsDir, configPath string, stm *SQLiteMemory) {
	cv.IndexToolGuidesAsync(filepath.Join(promptsDir, "tools_manuals"), false)
	docDir := filepath.Join(filepath.Dir(configPath), "documentation")
	if _, err := os.Stat(docDir); err != nil {
		cv.logger.Debug("Documentation directory not found, skipping indexing", "path", docDir)
		return
	}
	cv.IndexDirectoryAsync(docDir, "documentation", stm, false)
}

// markReady records that startup validation reached a final state. A closed
// store stays not ready, so nothing treats it as usable again.
func (cv *ChromemVectorDB) markReady() {
	cv.lifecycleMu.Lock()
	defer cv.lifecycleMu.Unlock()
	if !cv.closed.Load() {
		cv.ready.Store(true)
	}
}

// switchOn enables a validated store unless Close has started.
func (cv *ChromemVectorDB) switchOn() bool {
	cv.lifecycleMu.Lock()
	defer cv.lifecycleMu.Unlock()
	if cv.closed.Load() {
		return false
	}
	cv.disabled.Store(false)
	cv.ready.Store(true)
	return true
}

// runStartupValidation checks the embedding pipeline, loads the semantic index
// and, after a failure, keeps checking until both succeed or ctx ends.
func (cv *ChromemVectorDB) runStartupValidation(ctx context.Context, runtime embeddingRuntimeConfig) {
	defer cv.markReady()
	start := time.Now()
	dimensions := 0
	vec, err := validateEmbeddingWithRetry(ctx, runtime.EmbeddingFunc, 3, cv.logger)
	if err == nil {
		dimensions = len(vec)
		err = cv.loadValidatedIndex(ctx, dimensions)
	}
	recovered := false
	if err != nil {
		if ctx.Err() != nil {
			cv.logger.Debug("Embedding pipeline validation canceled during VectorDB close")
			return
		}
		cv.logger.Warn("Embedding pipeline validation failed. Long-term memory is off; AuraGo keeps checking in the background.", "error", err)
		cv.disabled.Store(true)
		cv.recovery.mu.Lock()
		cv.recovery.pending = true
		cv.recovery.mu.Unlock()
		cv.markReady()
		var ok bool
		if dimensions, ok = cv.awaitEmbeddingRecovery(ctx); !ok {
			return
		}
		recovered = true
	}
	// The index is loaded before the store is switched on, so no search sees it half filled.
	if !cv.switchOn() {
		return
	}
	if err := cv.reconcileCorpusSingleFlight(ctx); err != nil {
		cv.logger.Error("Document corpus reindex remains pending", "error", err)
	}
	// Documents blocked above by a failed embedding are retried in the
	// background; Close stops the loop through validationCancel and waits for it.
	cv.startBlockedEmbeddingRetry(ctx)
	latency := time.Since(start)
	cv.logger.Info("Embedding pipeline validated", "vector_dimensions", dimensions, "provider", runtime.Provider, "docs", cv.collection.Count(), "latency", latency, "recovered", recovered)
	if !recovered {
		if runtime.Local && latency > 500*time.Millisecond {
			cv.logger.Warn("Local embeddings are slow. Consider enabling GPU passthrough (use_host_gpu) or using a cloud provider.", "latency", latency)
		}
		return
	}
	cv.recovery.mu.Lock()
	cv.recovery.pending, cv.recovery.recovered = false, true
	hooks := cv.recovery.hooks
	cv.recovery.hooks = nil
	cv.recovery.mu.Unlock()
	for _, hook := range hooks {
		cv.runRecoveryHook(hook)
	}
}

// loadValidatedIndex may run again after a partial load: documents are keyed by
// ID, and deletions made in between have already left the derived index.
func (cv *ChromemVectorDB) loadValidatedIndex(ctx context.Context, dimensions int) error {
	cv.rememberEmbeddingDimension(dimensions)
	return cv.loadCorpusIndex(ctx)
}

// awaitEmbeddingRecovery checks once per round, also after errors that looked
// permanent, because a key or a model can be supplied later.
func (cv *ChromemVectorDB) awaitEmbeddingRecovery(ctx context.Context) (int, bool) {
	for attempt := 0; ; attempt++ {
		timer := time.NewTimer(embeddingRecoveryPause(attempt))
		select {
		case <-ctx.Done():
			timer.Stop()
			return 0, false
		case <-timer.C:
		}
		attemptCtx, cancel := context.WithTimeout(ctx, embeddingRecoveryTimeout)
		vec, err := cv.embeddingFunc(attemptCtx, "startup validation test")
		cancel()
		if err == nil {
			err = cv.loadValidatedIndex(ctx, len(vec))
		}
		if ctx.Err() != nil {
			return 0, false
		}
		if err == nil {
			return len(vec), true
		}
		cv.logger.Debug("Long-term memory is still unavailable", "attempt", attempt+1, "error", err)
	}
}
