package server

import (
	"errors"
	"io/fs"
	"path/filepath"
	"strings"
	"sync"

	"aurago/internal/aurasaga"
)

const (
	// auraSagaDir is the folder under the data directory that holds usage.json and the narration cache.
	auraSagaDir = "aura-saga"
	// auraSagaSlots is the size of each slot channel: calls running at the same time.
	auraSagaSlots = 2
)

// auraSagaRuntime is what the handlers of the app share, made once per data directory. Nothing in it holds a
// process or an open file, so no shutdown hook is needed.
//
// Part S5 reaches the story loader (rt.loader), the daily counters (rt.usage: UsageCalls and UsageChars), and the
// generated-text store (rt.texts) through the runtime a handler gets from acquireAuraSaga. It adds its own
// fields here (narration cache, narrator slots) in newAuraSagaRuntime.
type auraSagaRuntime struct {
	dataDir string
	loader  *aurasaga.Loader
	usage   *aurasaga.Usage
	texts   *aurasaga.TextStore

	windowSlots chan struct{} // ai/window
	talkSlots   chan struct{} // ai/talk and ai/intent share these

	narratorSlots chan struct{} // narrate: syntheses running at the same time

	narrationMu  sync.Mutex
	narration    *aurasaga.Cache // <data dir>/aura-saga/narration, rebuilt when the cap in the config changes
	narrationCap int64
}

// narrationCache returns the disk cache of narration clips for the cap in bytes (the config can change at run
// time, so the cache follows it). A cap of 0 or less returns nil: nothing is kept.
func (rt *auraSagaRuntime) narrationCache(capBytes int64) *aurasaga.Cache {
	if capBytes <= 0 {
		return nil
	}
	rt.narrationMu.Lock()
	defer rt.narrationMu.Unlock()
	if rt.narration == nil || rt.narrationCap != capBytes {
		rt.narration = aurasaga.NewCache(filepath.Join(rt.dataDir, auraSagaDir, "narration"), capBytes)
		rt.narrationCap = capBytes
	}
	return rt.narration
}

func newAuraSagaRuntime(dataDir string, ui fs.FS) *auraSagaRuntime {
	return &auraSagaRuntime{
		dataDir:     dataDir,
		loader:      aurasaga.NewLoader(ui),
		usage:       aurasaga.NewUsage(filepath.Join(dataDir, auraSagaDir, "usage.json"), nil),
		texts:       aurasaga.NewTextStore(nil),
		windowSlots: make(chan struct{}, auraSagaSlots),
		talkSlots:   make(chan struct{}, auraSagaSlots),

		narratorSlots: make(chan struct{}, auraSagaSlots),
	}
}

var errAuraSagaNoDataDir = errors.New("the data directory is unavailable")

// acquireAuraSaga returns the runtime for the current data directory; a changed directory gets a new one (the
// counters follow the directory).
func (s *Server) acquireAuraSaga() (*auraSagaRuntime, error) {
	if s == nil {
		return nil, errAuraSagaNoDataDir
	}
	cfg := s.ConfigSnapshot()
	if cfg == nil || strings.TrimSpace(cfg.Directories.DataDir) == "" {
		return nil, errAuraSagaNoDataDir
	}
	dataDir := normalizedVideoStudioRoot(cfg.Directories.DataDir)
	s.auraSagaMu.Lock()
	defer s.auraSagaMu.Unlock()
	if s.auraSaga != nil && s.auraSaga.dataDir == dataDir {
		return s.auraSaga, nil
	}
	ui := s.auraSagaUI
	if ui == nil {
		ui = uiFiles
	}
	s.auraSaga = newAuraSagaRuntime(dataDir, ui)
	return s.auraSaga, nil
}
