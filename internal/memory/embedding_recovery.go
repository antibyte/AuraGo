package memory

import (
	"context"
	"math/rand/v2"
	"os"
	"path/filepath"
	"sync"
	"time"

	"aurago/internal/config"
	"aurago/internal/embeddings"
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
// at startup. fn runs once, in its own goroutine, after a successful recovery or
// after EnableEmbeddings switched the store on, or at once when that already
// happened. It never runs after a normal start or after Close. Close waits for it.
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

// EnableEmbeddings switches on long-term memory that is off, using the embedding
// settings in cfg, for example after the first setup supplied a provider. The
// store stays the same object, so everything that received it at startup keeps
// working. The check of the provider runs in the background; the store stays off
// until it passes, and the check is repeated after a failure.
//
// It returns false when cfg disables embeddings, or when the store is closed,
// already on or still in its first check, or its document corpus is paused.
// Calling it again while its own check has not passed yet replaces the settings.
func (cv *ChromemVectorDB) EnableEmbeddings(cfg *config.Config) bool {
	// Built before the lock: creating a local runtime can take a while.
	runtime := buildEmbeddingRuntimeFromConfig(cfg, cv.logger)
	if runtime.Disabled {
		return false
	}
	cv.lifecycleMu.Lock()
	if cv.closed.Load() || !cv.disabled.Load() || (cv.corpus != nil && cv.corpus.indexPaused) {
		cv.lifecycleMu.Unlock()
		closeEmbeddingRuntime(runtime, cv.logger)
		return false
	}
	defer cv.lifecycleMu.Unlock()
	replaced := cv.setEmbeddingRuntime(runtime)
	// disabled stays set until the check passes, so no operation slips in between.
	cv.ready.Store(false)
	cv.recovery.mu.Lock()
	cv.recovery.pending = true
	cv.recovery.mu.Unlock()
	cv.startValidation(runtime, replaced, true)
	return true
}

// startValidation ends an earlier validation run and starts one for runtime. The
// new run waits for the earlier one, so only one of them touches the store, and
// then closes the embedder that runtime replaced. Callers hold lifecycleMu,
// except the constructor.
func (cv *ChromemVectorDB) startValidation(runtime embeddingRuntimeConfig, replaced embeddings.Embedder, late bool) {
	if cv.validationCancel != nil {
		cv.validationCancel()
	}
	earlier := cv.validationDone
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	cv.validationCancel, cv.validationDone = cancel, done
	cv.validationWg.Add(1)
	go func() {
		defer cv.validationWg.Done()
		defer close(done)
		if earlier != nil {
			<-earlier
		}
		if replaced != nil {
			if err := replaced.Close(); err != nil && cv.logger != nil {
				cv.logger.Warn("Could not close the replaced embedding runtime", "error", err)
			}
		}
		// Another model can have another vector size.
		cv.embeddingDimension.Store(0)
		cv.runStartupValidation(ctx, runtime, late)
	}()
}

// markReady records that validation reached a final state. A closed store stays
// not ready, so nothing treats it as usable again, and a cancelled run no longer
// changes the store.
func (cv *ChromemVectorDB) markReady(ctx context.Context) {
	cv.lifecycleMu.Lock()
	defer cv.lifecycleMu.Unlock()
	if !cv.closed.Load() && ctx.Err() == nil {
		cv.ready.Store(true)
	}
}

// switchOn enables a validated store unless Close has started or the run was
// cancelled.
func (cv *ChromemVectorDB) switchOn(ctx context.Context) bool {
	cv.lifecycleMu.Lock()
	defer cv.lifecycleMu.Unlock()
	if cv.closed.Load() || ctx.Err() != nil {
		return false
	}
	cv.disabled.Store(false)
	cv.ready.Store(true)
	return true
}

// runStartupValidation checks the embedding pipeline, loads the semantic index
// and, after a failure, keeps checking until both succeed or ctx ends. late
// marks a store that was off before this run, so the OnRecovered hooks are due
// even when the first check passes.
func (cv *ChromemVectorDB) runStartupValidation(ctx context.Context, runtime embeddingRuntimeConfig, late bool) {
	defer cv.markReady(ctx)
	start := time.Now()
	dimensions := 0
	vec, err := validateEmbeddingWithRetry(ctx, runtime.EmbeddingFunc, 3, cv.logger)
	if err == nil {
		dimensions = len(vec)
		err = cv.loadValidatedIndex(ctx, dimensions)
	}
	recovered := late
	if err != nil {
		if ctx.Err() != nil {
			cv.logger.Debug("Embedding pipeline validation canceled: the store is closing or its embedding settings were replaced")
			return
		}
		cv.logger.Warn("Embedding pipeline validation failed. Long-term memory is off; AuraGo keeps checking in the background.", "error", err)
		cv.disabled.Store(true)
		cv.recovery.mu.Lock()
		cv.recovery.pending = true
		cv.recovery.mu.Unlock()
		cv.markReady(ctx)
		var ok bool
		if dimensions, ok = cv.awaitEmbeddingRecovery(ctx); !ok {
			return
		}
		recovered = true
	}
	// The index is loaded before the store is switched on, so no search sees it half filled.
	if !cv.switchOn(ctx) {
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
