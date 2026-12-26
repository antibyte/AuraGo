package prompts

import (
	"context"
	"log/slog"
	"sync"
)

type moduleSnapshotKey struct{}

type moduleSnapshot struct {
	dir        string
	generation uint64
	modules    func() []PromptModule
}

// WithModuleSnapshot shares the validated root modules between layout
// attempts for one physical request. The next request must use a fresh context.
func WithModuleSnapshot(ctx context.Context, dir string, logger *slog.Logger) context.Context {
	snapshot := moduleSnapshot{dir: dir, generation: PromptCacheGeneration(), modules: sync.OnceValue(func() []PromptModule { return loadPromptModules(dir, logger) })}
	return context.WithValue(ctx, moduleSnapshotKey{}, snapshot)
}

func modulesForBuild(ctx context.Context, dir string, logger *slog.Logger) []PromptModule {
	if s, ok := ctx.Value(moduleSnapshotKey{}).(moduleSnapshot); ok && s.dir == dir && s.generation == PromptCacheGeneration() {
		return s.modules()
	}
	return loadPromptModules(dir, logger)
}
