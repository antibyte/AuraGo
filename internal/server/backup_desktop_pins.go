package server

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"aurago/internal/config"

	"gopkg.in/yaml.v3"
)

// agoPin keeps one folder setting of the restored configuration at the running one.
type agoPin struct{ section, key, value string }

// agoPinWorkspace finds the folder settings of the archive's config.yaml that would make AuraGo use another folder
// than it does now, for example because the backup comes from a machine with other paths. The restore writes into the
// running folders, so these settings keep their running value. A database that the archive carries for a pinned
// setting is redirected there too. A pinned value is spelled as in the running config.yaml when that names the folder.
func (s *Server) agoPinWorkspace(configData []byte, configRoot string, entries []agoImportEntry) []agoPin {
	if len(configData) == 0 {
		return nil
	}
	// Decoded loosely: a real config.yaml has top-level lists.
	var staged, running map[string]any
	if err := yaml.Unmarshal(configData, &staged); err != nil {
		s.Logger.Warn("[Backup] Cannot read the folder settings of the archive's config.yaml", "error", err)
		return nil
	}
	sqlite := s.restoreDirs().SQLite
	s.CfgMu.RLock()
	vdWorkspace, games, gameDB, cydDB, dataDir := s.Cfg.VirtualDesktop.WorkspaceDir, s.Cfg.GameMaker.WorkspacePath,
		s.Cfg.SQLite.GameMakerPath, s.Cfg.SQLite.CYDCreatorPath, s.Cfg.Directories.DataDir
	configPath := s.Cfg.ConfigPath
	s.CfgMu.RUnlock()
	if data, err := os.ReadFile(configPath); err != nil || yaml.Unmarshal(data, &running) != nil {
		running = nil // the pins then hold absolute paths
	}

	// resolve follows config.Load: relative to the folder of config.yaml.
	resolve := func(path string) string {
		if !filepath.IsAbs(path) {
			path = filepath.Join(configRoot, path)
		}
		return agoRealPath(path)
	}
	var pins []agoPin
	for _, setting := range []struct {
		section, key, active, fallback string
		databases                      []string // archive names that live where this setting points
	}{
		{"virtual_desktop", "workspace_dir", vdWorkspace, "agent_workspace/virtual_desktop", nil},
		{"game_maker", "workspace_path", games, "agent_workspace/virtual_desktop", nil},
		{"sqlite", "game_maker_path", gameDB, "data/game_maker.db", []string{"game_maker_path", "flows", "newspaper", "detective_legacy"}},
		{"sqlite", "cyd_creator_path", cydDB, "data/cyd_creator.db", []string{"cyd_creator_path"}},
		{"directories", "data_dir", dataDir, "data", nil},
	} {
		if setting.active == "" {
			continue
		}
		value := agoConfigString(staged, setting.section, setting.key)
		if strings.TrimSpace(value) == "" {
			value = setting.fallback
		}
		target, active := resolve(value), resolve(setting.active)
		if agoPathKey(target) == agoPathKey(active) {
			continue
		}
		// data/ entries are restored below the config root whatever data_dir says: keep a setting that reads them.
		if setting.key == "data_dir" && agoPathKey(target) == agoPathKey(agoRealPath(filepath.Join(configRoot, "data"))) {
			continue
		}
		kept := agoConfigString(running, setting.section, setting.key)
		if strings.TrimSpace(kept) == "" || agoPathKey(resolve(kept)) != agoPathKey(active) {
			abs, err := filepath.Abs(setting.active)
			if err != nil {
				continue
			}
			kept = filepath.ToSlash(abs)
		}
		pins = append(pins, agoPin{setting.section, setting.key, kept})
		for i, name := range setting.databases {
			archiveName := config.SQLiteArchivePrefix + name + ".db"
			live := sqlite[archiveName]
			if live == "" {
				continue
			}
			file := filepath.Base(live)
			location := filepath.Join(filepath.Dir(target), file)
			if i == 0 {
				location, file = target, filepath.Base(target)
			}
			agoRedirectDatabase(entries, archiveName, "data/"+file, location, live)
		}
	}
	return pins
}

// agoRedirectDatabase turns the entry that would land at the abandoned location into the portable entry of the
// database, so that it is restored to the running file.
func agoRedirectDatabase(entries []agoImportEntry, archiveName, plain, location, live string) {
	abs, err := filepath.Abs(live)
	if err != nil {
		return
	}
	found := -1
	for i, e := range entries {
		clean := filepath.ToSlash(e.clean)
		if e.isDir || strings.HasPrefix(clean, config.SQLiteArchivePrefix) {
			if clean == archiveName {
				return // the archive names it portably already
			}
			continue
		}
		if sameRestorePath(e.dest, abs) {
			return // it lands at the running file anyway
		}
		if sameRestorePath(e.dest, location) || clean == plain && !agoFileExists(location) {
			found = i
		}
	}
	if found >= 0 {
		entries[found].clean, entries[found].dest = filepath.FromSlash(archiveName), abs
	}
}

// agoApplyPins writes the pinned settings into the staged config.yaml.
func agoApplyPins(entries []agoImportEntry, pins []agoPin) error {
	if len(pins) == 0 {
		return nil
	}
	for _, entry := range entries {
		if entry.isDir || filepath.ToSlash(entry.clean) != "config.yaml" {
			continue
		}
		data, err := os.ReadFile(entry.stage)
		if err != nil {
			return fmt.Errorf("read staged configuration: %w", err)
		}
		var doc yaml.Node
		if err := yaml.Unmarshal(data, &doc); err != nil {
			return fmt.Errorf("parse staged configuration: %w", err)
		}
		if len(doc.Content) != 1 || doc.Content[0].Kind != yaml.MappingNode {
			return fmt.Errorf("configuration must be a YAML mapping")
		}
		for _, pin := range pins {
			section := agoConfigYAMLField(doc.Content[0], pin.section)
			if section.Kind == yaml.ScalarNode && section.ShortTag() == "!!null" {
				*section = yaml.Node{Kind: yaml.MappingNode, Tag: "!!map"}
			}
			if section.Kind != yaml.MappingNode {
				return fmt.Errorf("configuration section %s must be a YAML mapping", pin.section)
			}
			*agoConfigYAMLField(section, pin.key) = yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: pin.value}
		}
		if data, err = yaml.Marshal(&doc); err != nil {
			return fmt.Errorf("write staged configuration: %w", err)
		}
		return config.WriteFileAtomic(entry.stage, data, 0o600)
	}
	return nil
}

// agoConfigString reads section.key of a decoded configuration; "" when the section is missing or no mapping.
func agoConfigString(doc map[string]any, section, key string) string {
	values, _ := doc[section].(map[string]any)
	value, _ := values[key].(string)
	return value
}
