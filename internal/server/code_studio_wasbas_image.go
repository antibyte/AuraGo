package server

import (
	"bytes"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
)

// WasBas tools in the Code Studio image. deploy/docker/Dockerfile.code-studio
// builds wasbas-dev (check, run) and wasbas-lsp (the language server) in a
// stage of its own and copies both into the final image. That stage needs the
// AuraGo sources, which a release install does not ship: buildDefaultImage
// then removes the lines between the marker comments and builds the image
// without the tools.
const (
	codeStudioWasBasStageStart = "# >>> wasbas-tools"
	codeStudioWasBasStageEnd   = "# <<< wasbas-tools"
)

// codeStudioWasBasSourceDirs are the directories the WasBas tools are built
// from: the two commands and every package they import (go list -deps
// ./cmd/wasbas-dev ./cmd/wasbas-lsp), reduced to the top-most directories. The
// Dockerfile stage copies exactly these;
// TestCodeStudioWasBasImageStageMatchesPackageClosure keeps both lists equal
// to the package closure.
var codeStudioWasBasSourceDirs = []string{
	"cmd/wasbas-dev",
	"cmd/wasbas-lsp",
	"internal/wasbas",
	"internal/bluetooth",
	"internal/budget",
	"internal/chunking",
	"internal/config",
	"internal/dbutil",
	"internal/dockerutil",
	"internal/fileutil",
	"internal/httporigin",
	"internal/i18n",
	"internal/kgquality",
	"internal/llm",
	"internal/meshcore",
	"internal/networkshares",
	"internal/phonon",
	"internal/providerutil",
	"internal/sandbox",
	"internal/security",
	"internal/serialutil",
	"internal/speechlab",
	"internal/sudoticket",
	"internal/uid",
}

// codeStudioWasBasBuildContext returns the build context of the WasBas tool
// stage: go.mod, go.sum and every file of the directories above except tests,
// test data and hidden directories, named relative to root. It returns false
// when root has no sources (a release install).
func codeStudioWasBasBuildContext(root string) (map[string][]byte, bool) {
	files := make(map[string][]byte)
	for _, name := range []string{"go.mod", "go.sum"} {
		data, err := os.ReadFile(filepath.Join(root, name))
		if err != nil {
			return nil, false
		}
		files[name] = data
	}
	for _, dir := range codeStudioWasBasSourceDirs {
		err := filepath.WalkDir(filepath.Join(root, dir), func(path string, entry fs.DirEntry, err error) error {
			if err != nil {
				return err
			}
			if entry.IsDir() {
				if entry.Name() == "testdata" || strings.HasPrefix(entry.Name(), ".") {
					return fs.SkipDir
				}
				return nil
			}
			name, err := filepath.Rel(root, path)
			if err != nil {
				return err
			}
			name = filepath.ToSlash(name)
			if !entry.Type().IsRegular() || strings.HasSuffix(name, "_test.go") {
				return nil
			}
			data, err := os.ReadFile(path)
			if err != nil {
				return err
			}
			files[name] = data
			return nil
		})
		if err != nil {
			return nil, false
		}
	}
	return files, true
}

// stripCodeStudioWasBasStage removes the WasBas tool stage from the Code
// Studio Dockerfile: every line from a start marker up to and including the
// next end marker. A Dockerfile without markers comes back unchanged. The
// second result is false when the markers do not pair up; the content is then
// unusable and comes back unchanged.
func stripCodeStudioWasBasStage(content []byte) ([]byte, bool) {
	var out bytes.Buffer
	inside := false
	balanced := true
	for _, line := range bytes.SplitAfter(content, []byte("\n")) {
		switch strings.TrimSpace(string(line)) {
		case codeStudioWasBasStageStart:
			if inside {
				balanced = false
			}
			inside = true
		case codeStudioWasBasStageEnd:
			if !inside {
				balanced = false
			}
			inside = false
		default:
			if !inside {
				out.Write(line)
			}
		}
	}
	if inside {
		balanced = false
	}
	if !balanced {
		return content, false
	}
	return out.Bytes(), true
}
