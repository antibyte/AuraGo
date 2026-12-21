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
	Ptts: "v0.10.0",
	Files: map[string]File{
		"wasbas-speech.wasm":         {Size: 3934422, SHA256: "6428cac3022263a742122a0b0c637ecad0f4d797b9c6e7b1a6f71dc4031f5462"},
		"wasbas-speech-relaxed.wasm": {Size: 3955152, SHA256: "5f3352d57ddee80b9b80b75b95695454e4c8111a4118fbc3f0e57044ef4b66d3"},
		"wasbas-speech-LICENSES.txt": {Size: 296537, SHA256: "e42dc05032ec1a2da96277fa19f57bc5b9c6f3dd8b538b3deefbde9c95a8d2ad"},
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
