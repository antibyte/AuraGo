//go:build race

package server

import "time"

// The race detector makes the rewriting 10 to 20 times slower. A cost that grows with the
// square of the size is still far beyond this limit; the run without it checks the real one.
func init() {
	loadTestSize = 256 << 10
	loadTestLimit = 30 * time.Second
}
