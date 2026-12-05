package llamacpp

import (
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"runtime"

	"aurago/internal/onnxrt"
)

// PreparedCommit is the source pin of the prepared 2048-pixel capable runtime.
// Build remains the pin of the currently published embedding and chat packages.
const PreparedCommit = "d7fe2c6fa01ea39bb19787a8aa705cb8354b9ba2"

var ErrPreparedRuntime = errors.New("runtime_missing")

type preparedReceipt struct {
	Commit  string
	Target  string
	Backend string
	Bytes   int64
	SHA256  string
}

// PreparedDir returns the versioned runtime directory for operator-built packages.
func PreparedDir(dataDir, backend string) string {
	return filepath.Join(dataDir, "runtime", "llama.cpp", PreparedCommit, runtime.GOOS+"-"+runtime.GOARCH, backend)
}

// PreparedServer checks the locally installed runtime. The host operator owns
// the receipt and binary, written by the pinned-source build script.
func PreparedServer(dataDir, backend string, verify bool) (string, error) {
	if (runtime.GOOS != "windows" && runtime.GOOS != "linux") || runtime.GOARCH != "amd64" ||
		(backend != "cuda" && backend != "vulkan") || dataDir == "" {
		return "", ErrPreparedRuntime
	}
	dirs := []string{PreparedDir(dataDir, backend)}
	if runtime.GOOS == "linux" {
		dirs = append(dirs, PreparedDir("/opt/aurago", backend))
	}
	for _, dir := range dirs {
		if server, err := checkedPreparedServer(dir, backend, verify); err == nil {
			return server, nil
		}
	}
	return "", ErrPreparedRuntime
}

func checkedPreparedServer(dir, backend string, verify bool) (string, error) {
	info, err := os.Lstat(dir)
	if err != nil || !info.IsDir() {
		return "", ErrPreparedRuntime
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		return "", ErrPreparedRuntime
	}
	defer root.Close()
	info, err = root.Lstat("runtime.json")
	if err != nil || !info.Mode().IsRegular() || info.Size() > 4096 {
		return "", ErrPreparedRuntime
	}
	manifest, err := root.Open("runtime.json")
	if err != nil {
		return "", ErrPreparedRuntime
	}
	defer manifest.Close()
	var receipt preparedReceipt
	if err := json.NewDecoder(io.LimitReader(manifest, 4096)).Decode(&receipt); err != nil ||
		receipt.Commit != PreparedCommit || receipt.Target != runtime.GOOS+"-"+runtime.GOARCH ||
		receipt.Backend != backend || receipt.Bytes <= 0 {
		return "", ErrPreparedRuntime
	}
	name := "llama-server"
	if runtime.GOOS == "windows" {
		name += ".exe"
	}
	info, err = root.Lstat(name)
	if err != nil || !info.Mode().IsRegular() || info.Size() != receipt.Bytes {
		return "", ErrPreparedRuntime
	}
	path := filepath.Join(dir, name)
	if verify && !onnxrt.FileMatches(path, receipt.Bytes, receipt.SHA256) {
		return "", ErrPreparedRuntime
	}
	return path, nil
}
