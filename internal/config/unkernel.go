package config

// UnkernelConfig controls the browser Linux (unkernel): the Desktop app "Linux (unkernel)" and its page at /unkernel/
// (internal/unkernel). The Linux runs in the user's browser; the server only serves the page and its files.
type UnkernelConfig struct {
	Enabled bool `yaml:"enabled" json:"enabled"`
}
