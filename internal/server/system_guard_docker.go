package server

import (
	"context"
	"encoding/hex"
	"time"

	"aurago/internal/config"
	"aurago/internal/dockerhost"
	"aurago/internal/security"
	"aurago/internal/systemguard"
)

func (s *Server) checkSystemGuardDocker(ctx context.Context, cfg *config.Config, report *systemguard.Report) {
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	client, err := s.systemGuardDockerClient(ctx, cfg)
	var containers []dockerhost.ContainerSummary
	if err == nil {
		defer client.CloseIdleConnections()
		containers, err = dockerhost.ListContainers(ctx, client)
	}
	if err != nil {
		report.AddCheck("docker_ports", systemguard.StatusUnknown)
		report.AddCheck("docker_access", systemguard.StatusUnknown)
		return
	}
	checkContainerAccess(ctx, report, containers, func(ctx context.Context, id string) (dockerhost.HostAccess, error) {
		return dockerhost.InspectHostAccess(ctx, client, id)
	})
}

func checkContainerAccess(ctx context.Context, report *systemguard.Report, containers []dockerhost.ContainerSummary, inspect func(context.Context, string) (dockerhost.HostAccess, error)) {
	const source = "docker_access"
	var rows []systemguard.Socket
	start := len(report.Findings)
	partial, portsPartial := false, false
	inspected := 0
	for _, c := range containers {
		switch c.State {
		case "exited", "created", "dead", "removing":
			continue
		case "running", "paused", "restarting":
		default:
			partial, portsPartial = true, true
			continue
		}
		name := ""
		if len(c.Names) != 0 {
			name = security.Scrub(c.Names[0])
		}
		for _, p := range c.Ports {
			if len(rows) > systemguard.MaxSockets {
				portsPartial = true
				break
			}
			if p.PublicPort == 0 && p.IP == "" {
				continue // Exposed only inside Docker.
			}
			socket, ok := systemguard.NewSocket(p.Type, p.IP, p.PublicPort, 0, name)
			if !ok || p.PrivatePort <= 0 || p.PrivatePort > 65535 {
				portsPartial = true
				continue
			}
			socket.Target = p.PrivatePort
			rows = append(rows, socket)
		}
		if inspected >= 64 || ctx.Err() != nil {
			partial = true
			continue
		}
		inspected++
		access, err := inspect(ctx, c.FullID)
		if err != nil {
			// A partial response may still confirm privileged mode or a socket mount.
			partial = true
		}
		add := func(code, severity string) {
			f := systemguard.Finding{Check: source, Subject: systemguard.Key(c.FullID), Code: code, Severity: severity}
			if len(c.FullID) == 64 {
				if _, err := hex.DecodeString(c.FullID); err == nil {
					f.Detail = c.FullID[:12]
				}
			}
			report.Findings = append(report.Findings, f)
		}
		if access.Privileged {
			add("docker_privileged", SevCritical)
		}
		if access.Socket {
			add("docker_socket", SevCritical)
		}
		if access.Writable {
			add("docker_host_write", SevCritical)
		} else if access.SensitiveBind {
			add("docker_host_read", SevWarning)
		}
	}
	if partial {
		report.AddCheck(source, systemguard.StatusPartial)
	} else {
		report.Result(source, start)
	}
	report.AddPublished(rows, portsPartial)
}
