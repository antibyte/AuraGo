package systemguard

import (
	"bufio"
	"context"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/netip"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

func localSockets(ctx context.Context) ([]Socket, bool, error) {
	var rows []Socket
	inodes := map[string][]int{}
	read := 0
	for _, name := range []string{"tcp", "tcp6", "udp", "udp6"} {
		if ctx.Err() != nil {
			break
		}
		f, err := os.Open("/proc/self/net/" + name)
		if err != nil {
			continue
		}
		read++
		input := &io.LimitedReader{R: f, N: maxProbeOutput}
		scanner := bufio.NewScanner(input)
		scanner.Scan() // header
		for scanner.Scan() && ctx.Err() == nil && len(rows) <= MaxSockets {
			socket, inode, valid := procSocket(strings.Fields(scanner.Text()), name[:3])
			if valid {
				inodes[inode] = append(inodes[inode], len(rows))
				rows = append(rows, socket)
			}
		}
		f.Close()
		if scanner.Err() != nil || input.N == 0 {
			read--
		}
	}
	if read == 0 {
		return nil, false, errUnavailable
	}
	attributeLinuxSockets(ctx, rows, inodes)
	return rows, read < 4 || ctx.Err() != nil, nil
}

func procSocket(fields []string, protocol string) (Socket, string, bool) {
	if len(fields) < 10 || protocol == "tcp" && fields[3] != "0A" || protocol == "udp" && !strings.HasSuffix(fields[2], ":0000") {
		return Socket{}, "", false
	}
	rawAddr, rawPort, _ := strings.Cut(fields[1], ":")
	bytes, addrErr := hex.DecodeString(rawAddr)
	port, portErr := strconv.ParseUint(rawPort, 16, 16)
	if addrErr != nil || portErr != nil || len(bytes) != 4 && len(bytes) != 16 {
		return Socket{}, "", false
	}
	for i := 0; i < len(bytes); i += 4 {
		value := binary.BigEndian.Uint32(bytes[i : i+4])
		binary.NativeEndian.PutUint32(bytes[i:i+4], value)
	}
	ip, _ := netip.AddrFromSlice(bytes)
	socket, ok := NewSocket(protocol, ip.String(), int(port), 0, "")
	return socket, fields[9], ok
}

func attributeLinuxSockets(ctx context.Context, rows []Socket, inodes map[string][]int) {
	if len(inodes) == 0 || ctx.Err() != nil {
		return
	}
	// Prefer this process, even on a busy box where the bounded owner lookup stops early.
	self := strconv.Itoa(os.Getpid())
	f, err := os.Open("/proc")
	if err != nil {
		return
	}
	defer f.Close()
	names, _ := f.Readdirnames(4096)
	names = append([]string{self}, names...)
	fdsLeft := 12000
	for _, name := range names {
		if len(inodes) == 0 || fdsLeft <= 0 || ctx.Err() != nil {
			return
		}
		pid, err := strconv.Atoi(name)
		if err != nil {
			continue
		}
		base := filepath.Join("/proc", name)
		fdDir, err := os.Open(filepath.Join(base, "fd"))
		if err != nil {
			continue
		}
		fds, _ := fdDir.Readdirnames(min(fdsLeft, 1024))
		fdDir.Close()
		fdsLeft -= len(fds)
		service := ""
		for _, fd := range fds {
			link, err := os.Readlink(filepath.Join(base, "fd", fd))
			if err != nil || !strings.HasPrefix(link, "socket:[") || !strings.HasSuffix(link, "]") {
				continue
			}
			inode := link[8 : len(link)-1]
			matches := inodes[inode]
			if len(matches) == 0 {
				continue
			}
			if service == "" {
				comm, _ := os.ReadFile(filepath.Join(base, "comm"))
				service = strings.TrimSpace(string(comm))
			}
			for _, i := range matches {
				rows[i].PID, rows[i].Service = pid, service
			}
			delete(inodes, inode)
		}
	}
}

func localFirewall(ctx context.Context) ([]Firewall, error) {
	for _, exe := range []string{"/usr/sbin/nft", "/sbin/nft", "/usr/bin/nft"} {
		if _, err := os.Stat(exe); err != nil {
			continue
		}
		raw, err := probe(ctx, exe, nil, "-j", "list", "ruleset")
		if err != nil {
			return nil, err
		}
		var dump struct {
			Entries []struct {
				Chain struct {
					Hook, Policy string
				}
			} `json:"nftables"`
		}
		if err := json.Unmarshal(raw, &dump); err != nil {
			return nil, err
		}
		var profiles []Firewall
		for _, row := range dump.Entries {
			if row.Chain.Hook == "input" && (row.Chain.Policy == "accept" || row.Chain.Policy == "drop") {
				profiles = append(profiles, Firewall{Profile: "nftables", State: "enabled", Inbound: row.Chain.Policy})
			}
		}
		return profiles, nil
	}
	return nil, errUnavailable
}

func localUpdates(ctx context.Context) (*Updates, error) {
	indexes, _ := filepath.Glob("/var/lib/apt/lists/*Release")
	var latest time.Time
	for _, index := range indexes {
		if info, err := os.Stat(index); err == nil && info.ModTime().After(latest) {
			latest = info.ModTime().UTC()
		}
	}
	if latest.IsZero() {
		return nil, errUnavailable
	}
	raw, err := probe(ctx, "/usr/bin/apt-get", []string{"LC_ALL=C"}, "--simulate", "--no-download", "upgrade")
	if err != nil {
		return nil, err
	}
	count := 0
	for line := range strings.SplitSeq(string(raw), "\n") {
		if strings.HasPrefix(line, "Inst ") {
			count++
		}
	}
	return &Updates{Source: "apt_cache", Count: count, AsOf: &latest}, nil
}
