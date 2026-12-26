// Package speech holds the pins of the WasBas speech engine (wasbas-speech.wasm, Phonon text to speech, built from
// tools/wasbas-speech) and runs the plain module under wazero.
package speech

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
)

// File is one pinned file: its exact size and SHA-256 (lower-case hex).
type File struct {
	Size   int64
	SHA256 string
}

// Build describes the vendored speech engine build.
type Build struct {
	ABI   int             // wb_abi_version of the modules
	Ptts  string          // gradium-ai/xn-ptts tag the modules are built from
	Files map[string]File // "wasbas-speech.wasm", "wasbas-speech-relaxed.wasm", "wasbas-speech-LICENSES.txt"
}

// EngineInfo is the pinned build: the SPEECH block of scripts/build-wasbas-vendor.mjs, repeated here. mirror_test.go
// compares it with every other copy.
var EngineInfo = Build{
	ABI:  1,
	Ptts: "v0.10.2",
	Files: map[string]File{
		"wasbas-speech.wasm":         {Size: 3998643, SHA256: "f0e4f9e625a3f72b9c3999fec40b5f24c363476492a5813ec9c098f7e4abeaf3"},
		"wasbas-speech-relaxed.wasm": {Size: 4019373, SHA256: "a84f7d71666524dccc27d99b9f5851536565a0edd301d1b1bd58ef282c05c1a9"},
		"wasbas-speech-LICENSES.txt": {Size: 296537, SHA256: "864beedf33a2e63e539ac738443c9177c40f713f938bc4c1957d935c3c975d21"},
	},
}

// CheckEngine verifies a module against its pin. It must pass before any byte of the module is compiled.
func CheckEngine(name string, wasm []byte) error {
	pin, ok := EngineInfo.Files[name]
	if !ok || int64(len(wasm)) != pin.Size {
		return errors.New("speech: engine size differs")
	}
	sum := sha256.Sum256(wasm)
	if hex.EncodeToString(sum[:]) != pin.SHA256 {
		return errors.New("speech: engine checksum differs")
	}
	return nil
}
