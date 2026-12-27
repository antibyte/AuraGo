package warnings

import (
	"log/slog"
	"sync"
	"time"

	"aurago/internal/config"
)

const (
	vectorDBReadyPollInterval = 500 * time.Millisecond
	// vectorDBRecoveryPollInterval paces the wait for a disabled store to switch
	// itself on.
	vectorDBRecoveryPollInterval = 5 * time.Second
	vectorDBWarningID            = "vectordb_validation_failed"
	vectorDBDisabledWarningID    = "vectordb_disabled"
)

// VectorDBHealth exposes the runtime readiness state needed for warning producers.
type VectorDBHealth interface {
	IsReady() bool
	IsDisabled() bool
}

// VectorDBMonitor emits a warning when embeddings are configured but the startup
// validation goroutine marks the VectorDB as disabled.
type VectorDBMonitor struct {
	reg    *Registry
	cfg    *config.Config
	vdb    VectorDBHealth
	logger *slog.Logger
}

// NewVectorDBMonitor creates a monitor for runtime VectorDB health warnings.
func NewVectorDBMonitor(reg *Registry, cfg *config.Config, vdb VectorDBHealth, logger *slog.Logger) *VectorDBMonitor {
	return &VectorDBMonitor{
		reg:    reg,
		cfg:    cfg,
		vdb:    vdb,
		logger: logger,
	}
}

// Start watches VectorDB readiness in the background. It is a no-op when embeddings
// are intentionally disabled in config (handled synchronously by checkVectorDBDisabled).
func (m *VectorDBMonitor) Start() {
	if m == nil || m.reg == nil || m.vdb == nil || !embeddingsConfigured(m.cfg) {
		return
	}
	go m.watch()
}

func (m *VectorDBMonitor) watch() {
	watchVectorDBHealth(m.reg, m.vdb, m.logger, vectorDBRecoveryPollInterval, func() bool { return false })
}

// watchVectorDBHealth keeps the warning in step with one store: it adds it when
// the store comes up disabled and removes it once the store is enabled. It ends
// without removing the warning when the watch is stale or the store is closed,
// because a newer store may own the warning then.
func watchVectorDBHealth(reg *Registry, vdb VectorDBHealth, logger *slog.Logger, poll time.Duration, stale func() bool) {
	if !waitUntilVectorDBReady(vdb, stale) || stale() {
		return
	}
	if !vdb.IsDisabled() {
		clearVectorDBWarning(reg, logger)
		return
	}

	description := "The embedding service did not pass the startup check, so long-term memory search and storage are off for now. " +
		"AuraGo keeps checking and switches long-term memory back on by itself. " +
		"If you changed the embedding configuration or this warning stays, check the application log and your embeddings settings in the Web UI."
	// A deliberately paused store is not checked again.
	if recovering, ok := vdb.(interface{ RecoveryPending() bool }); ok && !recovering.RecoveryPending() && vdb.IsDisabled() {
		description = "Long-term memory search and storage are off and AuraGo cannot switch them on by itself. " +
			"Check the application log and your embeddings settings in the Web UI, then restart AuraGo."
	}
	reg.Add(Warning{
		ID:          vectorDBWarningID,
		Severity:    SeverityWarning,
		Title:       "Long-Term Memory Unavailable",
		Description: description,
		Category:    CategorySystem,
	})
	if logger != nil {
		logger.Warn("Registered warning: long-term memory is unavailable")
	}

	for {
		time.Sleep(poll)
		if stale() || vectorDBClosed(vdb) || !vdb.IsReady() {
			return
		}
		if !vdb.IsDisabled() {
			clearVectorDBWarning(reg, logger)
			return
		}
	}
}

func vectorDBClosed(vdb VectorDBHealth) bool {
	closable, ok := vdb.(interface{ IsClosed() bool })
	return ok && closable.IsClosed()
}

func clearVectorDBWarning(reg *Registry, logger *slog.Logger) {
	for _, warning := range reg.Warnings() {
		if warning.ID != vectorDBWarningID {
			continue
		}
		reg.Remove(vectorDBWarningID)
		if logger != nil {
			logger.Info("Cleared vectordb_validation_failed: long-term memory is available again")
		}
		return
	}
}

func embeddingsConfigured(cfg *config.Config) bool {
	if cfg == nil {
		return false
	}
	provider := cfg.Embeddings.Provider
	return provider != "" && provider != "disabled"
}

// VectorDBRecoveryCoordinator deduplicates hot-reload recovery watchers so repeated
// setup saves do not leave stale goroutines acting on replaced VectorDB instances.
type VectorDBRecoveryCoordinator struct {
	mu  sync.Mutex
	gen uint64
}

// NewVectorDBRecoveryCoordinator creates a coordinator for VectorDB recovery watches.
func NewVectorDBRecoveryCoordinator() *VectorDBRecoveryCoordinator {
	return &VectorDBRecoveryCoordinator{}
}

var defaultVectorDBRecoveryCoordinator = NewVectorDBRecoveryCoordinator()

func (c *VectorDBRecoveryCoordinator) nextGeneration() uint64 {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.gen++
	return c.gen
}

func (c *VectorDBRecoveryCoordinator) isStale(gen uint64) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	return gen != c.gen
}

// WatchVectorDBRecovery monitors a replacement VectorDB after hot-reload (e.g. setup
// wizard) and keeps vectordb_validation_failed in step with it. It also removes the
// warning about a disabled provider, because cfg has one configured.
func WatchVectorDBRecovery(reg *Registry, cfg *config.Config, vdb VectorDBHealth, logger *slog.Logger) {
	defaultVectorDBRecoveryCoordinator.Watch(reg, cfg, vdb, logger)
}

// Watch starts recovery monitoring for the given VectorDB instance.
func (c *VectorDBRecoveryCoordinator) Watch(reg *Registry, cfg *config.Config, vdb VectorDBHealth, logger *slog.Logger) {
	if c == nil || reg == nil || vdb == nil || !embeddingsConfigured(cfg) {
		return
	}
	// The provider is configured now, so the warning about a disabled one is outdated.
	// The watch below reports a store that does not come up.
	reg.Remove(vectorDBDisabledWarningID)
	gen := c.nextGeneration()
	go watchVectorDBHealth(reg, vdb, logger, vectorDBRecoveryPollInterval, func() bool { return c.isStale(gen) })
}

// waitUntilVectorDBReady blocks until startup embedding validation completes.
// ChromemVectorDB always sets ready in its validation goroutine (including on
// failure) unless it is closed first, so this needs no hard timeout. It returns
// false for a closed store or a stale watch.
func waitUntilVectorDBReady(vdb VectorDBHealth, stale ...func() bool) bool {
	for !vdb.IsReady() {
		if vectorDBClosed(vdb) || (len(stale) > 0 && stale[0]()) {
			return false
		}
		time.Sleep(vectorDBReadyPollInterval)
	}
	return true
}
