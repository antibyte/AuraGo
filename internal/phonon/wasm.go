package phonon

import (
	"errors"
	"os"
	"path/filepath"
)

// wasmModelNames are the model files the WasBas speech module loads (spec 4.8), in the order of wb:tts-model:
// weights, tokenizer, config. default-voice.safetensors and the native runtime are not among them.
var wasmModelNames = []string{"model.q8.gguf", "tokenizer.json", "config.json"}

// ModelFiles returns the pins of the model files the WasBas speech module needs, in the order of wasmModelNames.
func ModelFiles() []File {
	out := make([]File, 0, len(wasmModelNames))
	for _, name := range wasmModelNames {
		for _, file := range manifest.ModelFiles {
			if file.Name == name {
				out = append(out, file)
			}
		}
	}
	return out
}

// ModelReady checks the model files of the WasBas speech module below root by size and SHA-256. Unlike Ready it
// does not need the native runtime binary.
func ModelReady(root string) error {
	if root == "" {
		return errors.New("Phonon resources are not installed")
	}
	for _, file := range ModelFiles() {
		if err := verifyFile(filepath.Join(root, "model", file.Name), file); err != nil {
			return err
		}
	}
	return nil
}

// ModelPath returns the path and pin of one model file of the WasBas speech module. Only the names of ModelFiles
// are accepted, never a path, and the file must be a regular file of the pinned size. The SHA-256 is checked by
// ModelReady and by the page, which refuses every file whose hash differs from the pin.
func ModelPath(root, name string) (string, File, error) {
	for _, file := range ModelFiles() {
		if root == "" || file.Name != name {
			continue
		}
		path := filepath.Join(root, "model", file.Name)
		info, err := os.Lstat(path)
		if err != nil || !info.Mode().IsRegular() || info.Size() != file.Size {
			return "", File{}, errors.New("Phonon model file is missing")
		}
		return path, file, nil
	}
	return "", File{}, errors.New("unknown Phonon model file")
}
