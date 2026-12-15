package config

import "strings"

// LocalGPUHost restricts VRAM coordination to the local engine and the
// deployment's own Docker socket proxy. Remote engines have independent GPUs.
func LocalGPUHost(host string, inDocker bool) bool {
	h := strings.ToLower(strings.TrimSpace(host))
	switch h {
	case "", "npipe:////./pipe/docker_engine", "tcp://127.0.0.1:2375", "tcp://localhost:2375":
		return true
	case "tcp://docker-proxy:2375", "http://docker-proxy:2375":
		return inDocker
	}
	return strings.HasPrefix(h, "unix:///") || strings.HasPrefix(h, "/")
}
