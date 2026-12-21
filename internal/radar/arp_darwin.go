//go:build darwin

package radar

import (
	"context"
	"time"
)

// ReadNeighbors reads macOS ARP and NDP neighbor tables CGO-free.
func ReadNeighbors(ctx context.Context) []NeighborEntry {
	cctx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	var v4, v6 []NeighborEntry
	if out, err := runBoundedCommand(cctx, "arp", "-an"); err == nil {
		v4 = ParseArpCommandOutput(string(out))
	}
	if out, err := runBoundedCommand(cctx, "ndp", "-an"); err == nil {
		v6 = ParseIPv6Neighbors(string(out))
	}
	return mergeNeighbors(v4, v6)
}
