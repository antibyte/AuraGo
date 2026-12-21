//go:build linux

package radar

import (
	"context"
	"os"
	"time"
)

// ReadNeighbors reads Linux IPv4/IPv6 ARP and NDP neighbor caches CGO-free.
func ReadNeighbors(ctx context.Context) []NeighborEntry {
	var procEntries []NeighborEntry
	if data, err := os.ReadFile("/proc/net/arp"); err == nil {
		procEntries = ParseProcNetARP(string(data))
	}
	cctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	var ipEntries []NeighborEntry
	if out, err := runBoundedCommand(cctx, "ip", "-j", "neigh", "show"); err == nil {
		ipEntries = ParseIPNeighJSON(out)
	}
	return mergeNeighbors(ipEntries, procEntries)
}
