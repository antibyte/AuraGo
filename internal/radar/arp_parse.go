package radar

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/netip"
	"os"
	"os/exec"
	"regexp"
	"strings"
	"time"

	"aurago/internal/sandbox"
)

const maxSubprocessOutput = 1 << 20 // 1 MiB

type boundedBuffer struct {
	buf bytes.Buffer
}

func (b *boundedBuffer) Write(p []byte) (int, error) {
	if len(p) > maxSubprocessOutput-b.buf.Len() {
		return 0, errors.New("radar probe output exceeds limit")
	}
	return b.buf.Write(p)
}

// runBoundedCommand executes a fixed system binary with sanitized environment,
// strict context cancellation, and a 1 MiB stdout cap.
func runBoundedCommand(ctx context.Context, exe string, args ...string) ([]byte, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	cmd := exec.CommandContext(ctx, exe, args...)
	cmd.Env = sandbox.FilterEnv(os.Environ())
	cmd.WaitDelay = time.Second
	var out boundedBuffer
	cmd.Stdout = &out
	err := cmd.Run()
	return out.buf.Bytes(), err
}

// ParseProcNetARP parses Linux /proc/net/arp table output.
func ParseProcNetARP(content string) []NeighborEntry {
	lines := strings.Split(content, "\n")
	if len(lines) <= 1 {
		return nil
	}
	var out []NeighborEntry
	for _, line := range lines[1:] {
		fields := strings.Fields(line)
		if len(fields) < 6 {
			continue
		}
		// Skip incomplete entries (flags == 0x0)
		if fields[2] == "0x0" {
			continue
		}
		addr, err := netip.ParseAddr(fields[0])
		if err != nil {
			continue
		}
		mac := normalizeMAC(fields[3])
		if mac == "" {
			continue
		}
		out = append(out, NeighborEntry{
			IP:        addr.Unmap().String(),
			MAC:       mac,
			Interface: fields[5],
			IsIPv6:    addr.Is6(),
		})
	}
	return out
}

// ParseIPNeighJSON parses output of `ip -j neigh show`.
func ParseIPNeighJSON(data []byte) []NeighborEntry {
	var rows []struct {
		Dst    string   `json:"dst"`
		Dev    string   `json:"dev"`
		LLAddr string   `json:"lladdr"`
		State  []string `json:"state"`
	}
	if err := json.Unmarshal(data, &rows); err != nil {
		return nil
	}
	var out []NeighborEntry
	for _, r := range rows {
		if r.Dst == "" || r.LLAddr == "" {
			continue
		}
		failed := false
		for _, st := range r.State {
			if strings.EqualFold(st, "FAILED") || strings.EqualFold(st, "INCOMPLETE") {
				failed = true
				break
			}
		}
		if failed {
			continue
		}
		addr, err := netip.ParseAddr(r.Dst)
		if err != nil {
			continue
		}
		mac := normalizeMAC(r.LLAddr)
		if mac == "" {
			continue
		}
		out = append(out, NeighborEntry{
			IP:        addr.Unmap().WithZone("").String(),
			MAC:       mac,
			Interface: r.Dev,
			IsIPv6:    addr.Is6(),
		})
	}
	return out
}

var (
	arpLineRe    = regexp.MustCompile(`(?i)(\d{1,3}(?:\.\d{1,3}){3})\s+\)?\s*(?:at\s+)?([0-9a-f]{2}(?:[:-][0-9a-f]{2}){5})`)
	arpMacLineRe = regexp.MustCompile(`(?i)\((\d{1,3}(?:\.\d{1,3}){3})\)\s+at\s+([0-9a-f]{1,2}(?::[0-9a-f]{1,2}){5})`)
	ipv6NeighRe  = regexp.MustCompile(`(?i)\b([0-9a-f:]+:[0-9a-f:]+)(?:%[\w.-]+)?\s+(?:at\s+)?([0-9a-f]{1,2}(?:[:-][0-9a-f]{1,2}){5})`)
)

// ParseArpCommandOutput parses Windows `arp -a` and macOS/BSD `arp -an` output.
func ParseArpCommandOutput(content string) []NeighborEntry {
	var out []NeighborEntry
	seen := make(map[string]struct{})
	add := func(ipStr, macStr string) {
		addr, err := netip.ParseAddr(ipStr)
		if err != nil {
			return
		}
		mac := normalizeMAC(expandShortMAC(macStr))
		if mac == "" {
			return
		}
		ipClean := addr.Unmap().String()
		if _, ok := seen[ipClean]; ok {
			return
		}
		seen[ipClean] = struct{}{}
		out = append(out, NeighborEntry{
			IP:     ipClean,
			MAC:    mac,
			IsIPv6: addr.Is6(),
		})
	}
	for _, line := range strings.Split(content, "\n") {
		if m := arpMacLineRe.FindStringSubmatch(line); len(m) == 3 {
			add(m[1], m[2])
			continue
		}
		if m := arpLineRe.FindStringSubmatch(line); len(m) == 3 {
			add(m[1], m[2])
		}
	}
	return out
}

// ParseIPv6Neighbors parses `netsh interface ipv6 show neighbors` and `ndp -an` lines.
func ParseIPv6Neighbors(content string) []NeighborEntry {
	var out []NeighborEntry
	seen := make(map[string]struct{})
	for _, line := range strings.Split(content, "\n") {
		m := ipv6NeighRe.FindStringSubmatch(line)
		if len(m) != 3 {
			continue
		}
		addr, err := netip.ParseAddr(m[1])
		if err != nil || !addr.Is6() || addr.IsMulticast() || addr.IsLoopback() {
			continue
		}
		mac := normalizeMAC(expandShortMAC(m[2]))
		if mac == "" {
			continue
		}
		ipClean := addr.WithZone("").String()
		if _, ok := seen[ipClean]; ok {
			continue
		}
		seen[ipClean] = struct{}{}
		out = append(out, NeighborEntry{
			IP:     ipClean,
			MAC:    mac,
			IsIPv6: true,
		})
	}
	return out
}

// expandShortMAC pads BSD/macOS single-digit octets like "0:1a:2:3:4:f".
func expandShortMAC(raw string) string {
	sep := ":"
	if strings.Contains(raw, "-") {
		sep = "-"
	}
	parts := strings.Split(raw, sep)
	if len(parts) != 6 {
		return raw
	}
	for i, p := range parts {
		if len(p) == 1 {
			parts[i] = "0" + p
		}
	}
	return strings.Join(parts, ":")
}

func mergeNeighbors(lists ...[]NeighborEntry) []NeighborEntry {
	seen := make(map[string]NeighborEntry)
	for _, list := range lists {
		for _, n := range list {
			if n.IP == "" || n.MAC == "" {
				continue
			}
			prev, ok := seen[n.IP]
			if !ok || prev.Interface == "" {
				seen[n.IP] = n
			}
		}
	}
	out := make([]NeighborEntry, 0, len(seen))
	for _, n := range seen {
		out = append(out, n)
	}
	return out
}
