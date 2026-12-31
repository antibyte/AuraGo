package desktopbackup

import (
	"path/filepath"
	"strings"

	"aurago/internal/config"
)

// RootsFromConfig derives the live folders with the rules of their owners:
// desktop.ConfigFromAuraConfig (workspace and data directory) and the Game
// Maker service (workspace path and the folder of its database).
func RootsFromConfig(cfg *config.Config) Roots {
	if cfg == nil {
		return Roots{}
	}
	workspace := strings.TrimSpace(cfg.VirtualDesktop.WorkspaceDir)
	if workspace == "" {
		workspace = filepath.Join(cfg.Directories.WorkspaceDir, "virtual_desktop")
	}
	dataDir := strings.TrimSpace(cfg.Directories.DataDir)
	if dataDir == "" {
		dataDir = "data"
	}
	gameData := ""
	if db := strings.TrimSpace(cfg.SQLite.GameMakerPath); db != "" {
		gameData = filepath.Dir(db)
	}
	games := cfg.GameMaker.WorkspacePath
	if strings.TrimSpace(games) == "" {
		games = ""
	}
	return Roots{
		Workspace: ResolveRoot(workspace),
		CYDData:   ResolveRoot(filepath.Join(dataDir, "cyd_creator")),
		Games:     ResolveRoot(games),
		GameData:  ResolveRoot(gameData),
	}
}

// ResolveRoot returns the absolute path with symlinks resolved. A folder that
// does not exist yet is resolved through its nearest existing parent.
func ResolveRoot(dir string) string {
	if dir == "" {
		return ""
	}
	abs, err := filepath.Abs(dir)
	if err != nil {
		return filepath.Clean(dir)
	}
	var missing []string
	for current := abs; ; {
		if real, err := filepath.EvalSymlinks(current); err == nil {
			return filepath.Join(append([]string{real}, missing...)...)
		}
		parent := filepath.Dir(current)
		if parent == current {
			return abs
		}
		missing = append([]string{filepath.Base(current)}, missing...)
		current = parent
	}
}
