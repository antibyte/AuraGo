// Package dyndns defines the contract between the Desktop and the dedicated
// registrar. The registrar and its signing credentials never run in AuraGo.
package dyndns

import (
	"regexp"
	"strings"
)

const (
	Zone  = "dyn.aurago.org"
	Limit = 3
)

type Request struct {
	Action   string `json:"action"`
	Email    string `json:"email,omitempty"`
	Language string `json:"language,omitempty"`
	Code     string `json:"code,omitempty"`
	Name     string `json:"name,omitempty"`
	Mode     string `json:"mode,omitempty"`
	Family   string `json:"family,omitempty"`
	Confirm  string `json:"confirm,omitempty"`
}

type Reply struct {
	Available *bool    `json:"available,omitempty"`
	Error     string   `json:"error,omitempty"`
	Token     string   `json:"token,omitempty"`
	Key       string   `json:"key,omitempty"`
	Names     []Record `json:"names,omitempty"`
}

type Record struct {
	Name    string `json:"name"`
	Mode    string `json:"mode,omitempty"`
	Family  string `json:"family,omitempty"`
	KeyID   string `json:"key_id,omitempty"`
	IPv4    string `json:"ipv4,omitempty"`
	IPv6    string `json:"ipv6,omitempty"`
	Expires int64  `json:"expires"`
	Pending bool   `json:"pending,omitempty"`
}

var label = regexp.MustCompile(`^[a-z][a-z0-9-]{1,30}[a-z0-9]$`)

func ValidName(name string) bool {
	switch name {
	case "www", "mail", "smtp", "imap", "pop", "webmail", "ns1", "ns2", "dns", "api", "auth", "login", "admin", "aurago", "auragobot", "autodiscover", "autoconfig", "localhost", "support", "abuse", "update", "router", "nic", "ftp", "vpn", "status", "postmaster", "hostmaster":
		return false
	}
	return label.MatchString(name) && !strings.Contains(name, "--")
}

func ValidFamily(family string) bool {
	return family == "ipv4" || family == "ipv6" || family == "both"
}
