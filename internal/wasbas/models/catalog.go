// Package models holds the catalogue of the on-device AI engine and models that
// WasBas programs can use, and the verified store that keeps their files.
package models

// File is one pinned file: its exact size and SHA-256 (lower-case hex).
type File struct {
	Size   int64
	SHA256 string
}

// Engine describes the vendored Cactus engine build.
type Engine struct {
	Version  string
	Revision string
	Files    map[string]File // "cactus.js", "cactus.wasm"
}

// Model is one downloadable model file, pinned to a repository revision.
type Model struct {
	Name     string
	Repo     string
	Revision string
	File     string
	License  string
	Size     int64
	SHA256   string
}

// EngineInfo is the pinned Cactus engine (pins.json, engine).
var EngineInfo = Engine{
	Version:  "4.2.2",
	Revision: "d5ad8824d2f5305114f9b2eceb1e7c682b4edfc1",
	Files: map[string]File{
		"cactus.js":   {Size: 62319, SHA256: "5c86183d227d5a4a82f7cc80079fff3d85543841c7086a357953218a4a7f0912"},
		"cactus.wasm": {Size: 1409412, SHA256: "97e7cd983709da956bd9a9baf53ca452d4c82c78a128ca04ec5676310e554b39"},
	},
}

var catalog = []Model{
	{
		Name:     "needle3",
		Repo:     "Cactus-Compute/needle3",
		Revision: "c95d25b4efa1e9601e785d92438e4ade0dbddbf8",
		File:     "needle3.cact",
		License:  "apache-2.0",
		Size:     35335380,
		SHA256:   "c9d915eca282ed42d1a09b143b592adb4cc6744ffe2d294adf5cfc5548170c38",
	},
	{
		Name:     "whistle",
		Repo:     "Cactus-Compute/whistle",
		Revision: "88cb00eeb8928ddbcd410b491584f938ba030b07",
		File:     "whistle.cact",
		License:  "apache-2.0",
		Size:     16919407,
		SHA256:   "b6e02f048568ac5d01a2042556c658061e699acbc0aa2a1439f52f3d461dffeb",
	},
	{
		Name:     "mirage",
		Repo:     "Cactus-Compute/mirage",
		Revision: "3d03cee88c0acbe4e71b94b567ab14e6e55f40c9",
		File:     "mirage.cact",
		License:  "apache-2.0",
		Size:     21611043,
		SHA256:   "4249a0f7515272ff76b9414bec17d7e7daf84b15b66c7fb4f17fce1e66f9f237",
	},
}

// Catalog returns a copy of the model catalogue: needle3, whistle, mirage.
func Catalog() []Model {
	return append([]Model(nil), catalog...)
}

// Lookup finds a model by its exact catalogue name.
func Lookup(name string) (Model, bool) {
	for _, m := range catalog {
		if m.Name == name {
			return m, true
		}
	}
	return Model{}, false
}

// URL is the pinned download address of a model file.
func URL(m Model) string {
	return "https://huggingface.co/" + m.Repo + "/resolve/" + m.Revision + "/" + m.File
}
