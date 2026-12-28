package dockerhost

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"path"
	"strings"

	"aurago/internal/dockerutil"
)

// HostAccess contains no Engine paths, environment, commands or labels.
type HostAccess struct {
	Privileged    bool
	Socket        bool
	SensitiveBind bool
	Writable      bool
}

func InspectHostAccess(ctx context.Context, c *dockerutil.Client, id string) (HostAccess, error) {
	var access HostAccess
	if err := validateContainerRef(id); err != nil {
		return access, err
	}
	var raw struct {
		HostConfig struct{ Privileged *bool }
		Mounts     []struct {
			Type, Source string
			RW           *bool
		}
	}
	if err := engineJSON(ctx, c, http.MethodGet, "containers/"+url.PathEscape(id)+"/json", &raw); err != nil {
		return access, err
	}
	incomplete := raw.HostConfig.Privileged == nil || raw.Mounts == nil
	access.Privileged = raw.HostConfig.Privileged != nil && *raw.HostConfig.Privileged
	for _, m := range raw.Mounts {
		if m.Type == "" {
			incomplete = true
			continue
		}
		if m.Type != "bind" && m.Type != "npipe" {
			continue
		}
		if m.Source == "" {
			incomplete = true
			continue
		}
		src := path.Clean(strings.ReplaceAll(m.Source, `\`, "/"))
		if path.Base(src) == "docker.sock" || strings.EqualFold(src, "/pipe/docker_engine") {
			access.Socket = true
			continue
		}
		if !sensitiveHostPath(src) {
			continue
		}
		if m.RW == nil {
			incomplete = true
			continue
		}
		if !*m.RW {
			switch src {
			case "/etc/localtime", "/etc/timezone", "/etc/hosts", "/etc/hostname", "/etc/resolv.conf", "/etc/ssl/certs", "/etc/ssl/certs/ca-certificates.crt":
				continue
			}
		}
		access.SensitiveBind = true
		access.Writable = access.Writable || *m.RW
	}
	if incomplete {
		return access, errors.New("incomplete container access metadata")
	}
	return access, nil
}

func sensitiveHostPath(src string) bool {
	switch src {
	case "/", "/boot", "/dev", "/home", "/run", "/usr", "/var", "/var/lib", "/var/run":
		return true
	}
	for _, root := range []string{"/etc", "/proc", "/root", "/sys", "/var/lib/docker"} {
		if src == root || strings.HasPrefix(src, root+"/") {
			return true
		}
	}
	if strings.HasPrefix(src, "/home/") {
		_, sub, found := strings.Cut(strings.TrimPrefix(src, "/home/"), "/")
		return !found || sub == ".ssh" || strings.HasPrefix(sub, ".ssh/")
	}
	return len(src) == 2 && src[1] == ':'
}
