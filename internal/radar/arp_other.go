//go:build !linux && !windows && !darwin

package radar

import "context"

// ReadNeighbors returns nil on unsupported platforms.
func ReadNeighbors(_ context.Context) []NeighborEntry {
	return nil
}
