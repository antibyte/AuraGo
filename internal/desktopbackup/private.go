package desktopbackup

import (
	"path/filepath"
	"runtime"
	"strings"

	"aurago/internal/config"
)

// CodeStudioDirName is the local history of Code Studio below the data folder.
const CodeStudioDirName = "code_studio"

// Own is AuraGo's own data, wherever it lies.
type Own struct {
	ConfigPath, DataDir string
	Databases           []string
}

// PrivateFiles reports the files of own that are never part of the ordinary
// desktop files: a backup leaves them out and a restore does not write them.
// It takes absolute paths whose links are resolved. Everything is resolved
// here once, so the check per file is a lookup.
func PrivateFiles(roots Roots, own Own) func(abs string) bool {
	key := func(path string) string { return FoldKey(filepath.ToSlash(filepath.Clean(path)), runtime.GOOS) }
	within := func(path, dir string) bool { return strings.HasPrefix(path, strings.TrimSuffix(dir, "/")+"/") }
	files, dataKeys := map[string]bool{}, map[string]bool{}
	var folders, allowed []string
	add := func(path string) {
		if path != "" {
			files[key(ResolveRoot(path))] = true
		}
	}
	for _, db := range own.Databases {
		for _, suffix := range []string{"", "-wal", "-shm", "-journal"} {
			add(db + suffix)
		}
	}
	add(own.ConfigPath)
	dataDirs := []string{own.DataDir}
	if own.ConfigPath != "" {
		root := filepath.Dir(own.ConfigPath)
		add(filepath.Join(root, ".env"))
		dataDirs = append(dataDirs, filepath.Join(root, "data"))
	}
	for _, dir := range dataDirs {
		if dir == "" {
			continue
		}
		dataKeys[key(ResolveRoot(dir))] = true
		add(filepath.Join(dir, "vault.bin"))
		add(filepath.Join(dir, "tokens.json"))
		for _, private := range []string{config.WhatsAppStoreDir(dir), filepath.Join(dir, CodeStudioDirName)} {
			if private != "" {
				folders = append(folders, key(ResolveRoot(private)))
			}
		}
	}
	// The whole data folder, when somebody placed it inside a desktop folder.
	if own.DataDir != "" {
		data := key(ResolveRoot(own.DataDir))
		for _, root := range []string{roots.Workspace, roots.Games} {
			if root != "" && within(data, key(root)) {
				folders = append(folders, data)
				break
			}
		}
	}
	// Build artefacts are part of the backup although they live in the data folder.
	if roots.CYDData != "" {
		allowed = append(allowed, key(filepath.Join(roots.CYDData, "artifacts")))
	}
	return func(abs string) bool {
		path := key(abs)
		if files[path] {
			return true
		}
		if name := path[strings.LastIndex(path, "/")+1:]; strings.HasPrefix(strings.ToLower(name), "systemguard") &&
			strings.HasSuffix(strings.ToLower(name), ".json") && dataKeys[key(filepath.Dir(abs))] {
			return true
		}
		for _, dir := range folders {
			if within(path, dir) {
				for _, keep := range allowed {
					if within(path, keep) {
						return false
					}
				}
				return true
			}
		}
		return false
	}
}
