package config

import "strings"

// UnkernelConfig controls the browser Linux (unkernel): the Desktop app "Linux (unkernel)", its page at /unkernel/
// (internal/unkernel) and its guest network. The Linux runs in the user's browser; the server serves the page and
// carries the guest's TCP connections (Wisp at /api/unkernel/wisp). AgentAccess lets the agent tool browser_linux
// reach the open page through /api/unkernel/bridge; while Network.Enabled the tool also needs
// agent.allow_network_requests, because the guest's internet is the same for the agent and the user.
type UnkernelConfig struct {
	Enabled     bool                  `yaml:"enabled" json:"enabled"`
	AgentAccess bool                  `yaml:"agent_access" json:"agent_access"`
	Network     UnkernelNetworkConfig `yaml:"network" json:"network"`
}

// UnkernelNetworkConfig is the guest network: public addresses only; LAN addresses (RFC 1918, ULA) only with
// AllowLAN and an AllowedHosts entry ("host:port" or CIDR; other entries are ignored).
type UnkernelNetworkConfig struct {
	Enabled      bool     `yaml:"enabled" json:"enabled"`
	AllowLAN     bool     `yaml:"allow_lan" json:"allow_lan"`
	AllowedHosts []string `yaml:"allowed_hosts" json:"allowed_hosts"`
}

// NormalizeUnkernelConfig trims the allowed_hosts entries and drops empty ones; a missing list becomes empty.
func NormalizeUnkernelConfig(c *UnkernelConfig) {
	hosts := make([]string, 0, len(c.Network.AllowedHosts))
	for _, h := range c.Network.AllowedHosts {
		if h = strings.TrimSpace(h); h != "" {
			hosts = append(hosts, h)
		}
	}
	c.Network.AllowedHosts = hosts
}
