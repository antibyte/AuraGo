// Package systemguard collects passive security evidence from the AuraGo runtime.
package systemguard

import (
	"context"
	"errors"
	"maps"
	"net/netip"
	"os"
	"runtime"
	"slices"
	"strings"
	"time"

	"github.com/shirou/gopsutil/v4/host"
)

const (
	StatusOK      = "ok"
	StatusFinding = "finding"
	StatusPartial = "partial"
	StatusUnknown = "unknown"
	MaxSockets    = 1000
)

type Check struct {
	ID     string `json:"id"`
	Status string `json:"status"`
	Detail string `json:"detail,omitempty"`
}

type Finding struct {
	ID          string `json:"id"`
	Code        string `json:"code"`
	Severity    string `json:"severity"`
	Title       string `json:"title,omitempty"`
	Description string `json:"description,omitempty"`
	Detail      string `json:"detail,omitempty"`
	Before      string `json:"before,omitempty"`
	After       string `json:"after,omitempty"`
	Check       string `json:"-"`
	Subject     string `json:"-"`
}

type Socket struct {
	Protocol string `json:"protocol"`
	Address  string `json:"address"`
	Port     int    `json:"port"`
	Binding  string `json:"binding"`
	PID      int    `json:"pid,omitempty"`
	Service  string `json:"service,omitempty"`
	Target   int    `json:"target,omitempty"` // container port, for published mappings
}

type Firewall struct {
	Profile string `json:"profile"`
	State   string `json:"state"`
	Inbound string `json:"inbound,omitempty"`
}

type Updates struct {
	Source string     `json:"source"`
	Count  int        `json:"count"`
	AsOf   *time.Time `json:"as_of,omitempty"`
}

type Report struct {
	Scope     string     `json:"scope"`
	Platform  string     `json:"platform"`
	Version   string     `json:"version,omitempty"`
	Checks    []Check    `json:"checks"`
	Findings  []Finding  `json:"findings"`
	Sockets   []Socket   `json:"sockets"`
	Published []Socket   `json:"published,omitempty"`
	Firewall  []Firewall `json:"firewall,omitempty"`
	Updates   *Updates   `json:"updates,omitempty"`
}

type Options struct {
	Container    bool
	LoopbackOnly bool
	AuraGoPorts  []int
	ConfigFile   string
	VaultFile    string
	ExtraFiles   map[string]string
	NetworkOnly  bool
}

func Collect(ctx context.Context, opts Options) Report {
	report := Report{Scope: "native", Platform: runtime.GOOS, Checks: []Check{}, Findings: []Finding{}, Sockets: []Socket{}}
	if opts.Container {
		report.Scope = "container"
	}
	platformCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
	platform, _, version, _ := host.PlatformInformationWithContext(platformCtx)
	cancel()
	if platform != "" {
		report.Platform = platform
	}
	report.Version = version

	socketCtx, cancel := context.WithTimeout(ctx, 8*time.Second)
	sockets, partial, err := localSockets(socketCtx)
	cancel()
	if err != nil {
		report.AddCheck("listeners", StatusUnknown)
	} else {
		report.Sockets = orderedSockets(sockets)
		if len(report.Sockets) > MaxSockets {
			partial = true
			report.Sockets = report.Sockets[:MaxSockets]
		}
		status := StatusOK
		if partial {
			status = StatusPartial
		}
		for _, socket := range report.Sockets {
			if opts.LoopbackOnly && socket.PID == os.Getpid() && socket.Binding != "loopback" && slices.Contains(opts.AuraGoPorts, socket.Port) {
				report.AddFinding("listeners", "listener_scope_drift", "warning")
				if !partial {
					status = StatusFinding
				}
				break
			}
		}
		report.AddCheck("listeners", status)
	}

	firewallCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	firewall, err := localFirewall(firewallCtx)
	cancel()
	switch {
	case err != nil || len(firewall) == 0:
		report.AddCheck("firewall", StatusUnknown)
	default:
		report.Firewall = firewall
		status := StatusOK
		for _, profile := range firewall {
			if profile.State == "disabled" {
				report.AddFinding("firewall", "firewall_disabled", "warning")
				status = StatusFinding
				break
			}
			if profile.State == "unknown" {
				status = StatusPartial
			}
		}
		report.AddCheck("firewall", status)
	}

	if opts.NetworkOnly {
		return report
	}
	files := map[string]string{"config_permissions": opts.ConfigFile, "vault_permissions": opts.VaultFile}
	maps.Copy(files, opts.ExtraFiles)
	for _, id := range slices.Sorted(maps.Keys(files)) {
		fileCtx, cancel := context.WithTimeout(ctx, 4*time.Second)
		broad, err := localFileAccess(fileCtx, files[id], id == "data_permissions")
		cancel()
		switch {
		case err != nil:
			report.AddCheck(id, StatusUnknown)
		case broad:
			severity := "warning"
			if id == "env_permissions" || id == "key_permissions" {
				severity = "critical"
			}
			report.AddFinding(id, id, severity)
			report.AddCheck(id, StatusFinding)
		default:
			report.AddCheck(id, StatusOK)
		}
	}

	updateCtx, cancel := context.WithTimeout(ctx, 15*time.Second)
	updates, err := localUpdates(updateCtx)
	cancel()
	switch {
	case err != nil || updates == nil:
		report.AddCheck("updates", StatusUnknown)
	case updates.Count > 0:
		report.Updates = updates
		report.AddFinding("updates", "updates_pending", "warning")
		report.AddCheck("updates", StatusFinding)
	default:
		report.Updates = updates
		// An empty local cache is weaker evidence than a current update check.
		report.AddCheck("updates", StatusPartial)
	}
	return report
}

func (r *Report) AddPublished(rows []Socket, err error) {
	if err != nil {
		r.AddCheck("docker_ports", StatusUnknown)
		return
	}
	r.Published = orderedSockets(rows)
	status := StatusOK
	if len(r.Published) > MaxSockets {
		r.Published = r.Published[:MaxSockets]
		status = StatusPartial
	}
	for _, socket := range r.Published {
		if socket.Binding == "all" {
			r.AddFinding("docker_ports", "docker_wide_binding", "info")
			if status == StatusOK {
				status = StatusFinding
			}
			break
		}
	}
	r.AddCheck("docker_ports", status)
}

func (r *Report) AddCheck(id, status string) {
	r.Checks = append(r.Checks, Check{ID: id, Status: status})
}

func (r *Report) AddFinding(check, code, severity string) {
	r.Findings = append(r.Findings, Finding{Check: check, Code: code, Severity: severity})
}

func NewSocket(protocol, address string, port, pid int, service string) (Socket, bool) {
	ip, err := netip.ParseAddr(address)
	if err != nil || port <= 0 || port > 65535 || (protocol != "tcp" && protocol != "udp") {
		return Socket{}, false
	}
	ip = ip.Unmap()
	binding := "interface"
	if ip.IsLoopback() {
		binding = "loopback"
	} else if ip.IsUnspecified() {
		binding = "all"
	}
	return Socket{Protocol: protocol, Address: ip.String(), Port: port, Binding: binding, PID: pid, Service: service}, true
}

func orderedSockets(rows []Socket) []Socket {
	slices.SortFunc(rows, func(a, b Socket) int {
		if a.Port != b.Port {
			return a.Port - b.Port
		}
		if cmp := strings.Compare(a.Protocol, b.Protocol); cmp != 0 {
			return cmp
		}
		if cmp := strings.Compare(a.Address, b.Address); cmp != 0 {
			return cmp
		}
		if a.PID != b.PID {
			return a.PID - b.PID
		}
		if a.Target != b.Target {
			return a.Target - b.Target
		}
		return strings.Compare(a.Service, b.Service)
	})
	return slices.Compact(rows)
}

var errUnavailable = errors.New("local security evidence unavailable")
