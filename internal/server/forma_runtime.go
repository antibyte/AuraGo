package server

import (
	"context"
	"errors"
	"path/filepath"
	"sync"
	"sync/atomic"
	"time"

	"aurago/internal/config"
	"aurago/internal/desktop"
	"aurago/internal/forma"
	"aurago/internal/tools"
)

const formaOwnerScope = "owner"
const formaVisualTimeout = 30 * time.Second

var (
	errFormaDisabled = errors.New("Forma is disabled")
	errFormaDenied   = errors.New("Forma permission is required")
	errFormaReadonly = errors.New("Forma is read-only")
	errFormaOffline  = errors.New("Forma runtime is unavailable")
	errFormaRevoked  = errors.New("Forma permission or configuration changed")
)

type formaUse uint8

const (
	formaStudio formaUse = iota
	formaChat
	formaGameMaker
	formaStorymaker
	formaDownload
	formaSelftest
)

type formaRuntime struct {
	mu      sync.Mutex
	closed  bool
	path    string
	engine  *forma.Engine
	library *forma.Library
	epoch   atomic.Uint64

	jobsMu sync.Mutex
	jobs   map[string]*formaJob
}

func formaPolicy(cfg *config.Config, use formaUse, write bool) error {
	if cfg == nil || !cfg.Forma.Enabled || cfg.EggMode.Enabled {
		return errFormaDisabled
	}
	switch use {
	case formaStudio:
		if !cfg.VirtualDesktop.Enabled {
			return errFormaDisabled
		}
		if write && cfg.VirtualDesktop.ReadOnly {
			return errFormaReadonly
		}
	case formaChat:
		if write && !cfg.Forma.AgentWrite || !write && !cfg.Forma.AgentRead {
			return errFormaDenied
		}
	case formaGameMaker:
		if !cfg.Forma.GameMakerEnabled || !cfg.VirtualDesktop.Enabled || !cfg.GameMaker.Enabled {
			return errFormaDisabled
		}
		if write && (cfg.VirtualDesktop.ReadOnly || cfg.GameMaker.ReadOnly || !cfg.GameMaker.AllowEdit) {
			return errFormaReadonly
		}
		// Generation and imports only update the writable game draft.
		return nil
	case formaStorymaker:
		if !cfg.Forma.StorymakerEnabled || !cfg.VirtualDesktop.Enabled || !cfg.Storymaker.Enabled {
			return errFormaDisabled
		}
		if write && cfg.VirtualDesktop.ReadOnly {
			return errFormaReadonly
		}
		// Only the active project receives a copy. The owner library is read-only here.
		return nil
	case formaDownload:
		// A browser owner can download an immutable chat export with the
		// Desktop disabled. This route never exposes the library index.
		if !cfg.VirtualDesktop.Enabled && !cfg.Forma.AgentRead {
			return errFormaDisabled
		}
	}
	if write && cfg.Forma.ReadOnly {
		return errFormaReadonly
	}
	return nil
}

func (s *Server) updateFormaPolicy(previous, cfg *config.Config) {
	if previous == nil || previous.Forma == cfg.Forma &&
		previous.EggMode.Enabled == cfg.EggMode.Enabled &&
		previous.VirtualDesktop.Enabled == cfg.VirtualDesktop.Enabled &&
		previous.VirtualDesktop.ReadOnly == cfg.VirtualDesktop.ReadOnly &&
		previous.VirtualDesktop.WorkspaceDir == cfg.VirtualDesktop.WorkspaceDir &&
		previous.GameMaker.Enabled == cfg.GameMaker.Enabled &&
		previous.GameMaker.ReadOnly == cfg.GameMaker.ReadOnly &&
		previous.GameMaker.AllowEdit == cfg.GameMaker.AllowEdit &&
		previous.Storymaker.Enabled == cfg.Storymaker.Enabled &&
		previous.Directories.DataDir == cfg.Directories.DataDir {
		return
	}
	s.forma.epoch.Add(1)
	s.forma.cancelJobs()
	if (formaPolicy(previous, formaStudio, false) == nil) != (formaPolicy(cfg, formaStudio, false) == nil) {
		go s.announceFormaAvailability()
	}
}

func (s *Server) announceFormaAvailability() {
	s.DesktopMu.Lock()
	hub := s.DesktopHub
	s.DesktopMu.Unlock()
	broadcastDesktopEvent(s, hub, desktop.Event{Type: "desktop_changed", CreatedAt: time.Now().UTC(), Payload: map[string]any{
		"operation": "app_availability", "app_id": "forma-studio",
		"available": formaPolicy(s.ConfigSnapshot(), formaStudio, false) == nil,
	}})
}

func (r *formaRuntime) open(ctx context.Context, path string) (*forma.Engine, *forma.Library, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.closed || path == "" || r.path != "" && r.path != path {
		return nil, nil, errFormaOffline
	}
	if r.engine != nil {
		return r.engine, r.library, nil
	}
	if err := ctx.Err(); err != nil {
		return nil, nil, err
	}
	// Protect the startup database and all SQLite companions even if a later
	// config save changes data_dir before the next process start.
	for _, file := range []string{path, path + "-wal", path + "-shm", path + "-journal"} {
		if err := tools.RegisterProtectedSystemFile(file); err != nil {
			return nil, nil, err
		}
	}
	engine, err := forma.NewEngine(ctx)
	if err != nil {
		return nil, nil, err
	}
	library, err := forma.OpenLibrary(path)
	if err != nil {
		_ = engine.Close(context.Background())
		return nil, nil, err
	}
	r.path, r.engine, r.library = path, engine, library
	return engine, library, nil
}

func (s *Server) closeForma() {
	s.forma.epoch.Add(1)
	s.forma.cancelJobs()
	r := &s.forma
	r.mu.Lock()
	defer r.mu.Unlock()
	r.closed = true
	if r.engine != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		_ = r.engine.Close(ctx)
		cancel()
		_ = r.library.Close()
	}
}

type formaAccess struct {
	server  *Server
	epoch   uint64
	use     formaUse
	write   bool
	engine  *forma.Engine
	library *forma.Library
}

func (s *Server) openForma(ctx context.Context, use formaUse, write bool) (formaAccess, error) {
	acc := formaAccess{server: s, use: use, write: write, epoch: s.forma.epoch.Load()}
	cfg := s.ConfigSnapshot()
	if err := formaPolicy(cfg, use, write); err != nil {
		return acc, err
	}
	path := config.FormaDBPath(cfg)
	if path == "" {
		return acc, errFormaOffline
	}
	path, err := filepath.Abs(path)
	if err != nil {
		return acc, err
	}
	acc.engine, acc.library, err = s.forma.open(ctx, path)
	if err == nil {
		err = acc.check(ctx)
	}
	return acc, err
}

func (a formaAccess) check(ctx context.Context) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	if a.epoch != a.server.forma.epoch.Load() {
		return errFormaRevoked
	}
	return formaPolicy(a.server.ConfigSnapshot(), a.use, a.write)
}

func (a formaAccess) publish(ctx context.Context, commit func() error) error {
	a.server.CfgMu.RLock()
	defer a.server.CfgMu.RUnlock()
	if err := a.check(ctx); err != nil {
		return err
	}
	return publishDesktopResult(ctx, commit)
}

func (a formaAccess) save(ctx context.Context, request forma.SaveRequest) (revision forma.Revision, err error) {
	err = a.publish(ctx, func() error {
		revision, err = a.library.Save(ctx, formaOwnerScope, request)
		return err
	})
	return revision, err
}

func (s *Server) formaGameMakerAllowed(write bool) bool {
	return formaPolicy(s.ConfigSnapshot(), formaGameMaker, write) == nil
}

func (s *Server) formaGameMakerArtifact(ctx context.Context, id string, revision int) (forma.BuildResult, error) {
	if revision < 1 {
		return forma.BuildResult{}, forma.ErrInvalidRequest
	}
	acc, err := s.openForma(ctx, formaGameMaker, false)
	if err != nil {
		return forma.BuildResult{}, err
	}
	model, err := acc.library.Get(ctx, formaOwnerScope, id, revision)
	if err == nil {
		err = acc.check(ctx)
	}
	if err != nil {
		return forma.BuildResult{}, err
	}
	return forma.BuildResult{Inspection: model.Inspection, GLB: model.GLB}, nil
}

func (s *Server) formaGameMakerGenerate(ctx context.Context, source string) (forma.BuildResult, error) {
	acc, err := s.openForma(ctx, formaGameMaker, true)
	if err != nil {
		return forma.BuildResult{}, err
	}
	build, err := acc.engine.Build(ctx, source)
	if err == nil {
		err = acc.check(ctx)
	}
	return build, err
}

func (s *Server) formaGameMakerReference(ctx context.Context) (string, error) {
	acc, err := s.openForma(ctx, formaGameMaker, false)
	if err != nil {
		return "", err
	}
	ref, err := acc.engine.Reference(ctx, "")
	if err == nil {
		err = acc.check(ctx)
	}
	return ref, err
}
