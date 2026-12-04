package systemguard

import (
	"context"
	"os"
	"strings"
)

func socketCoveragePartial() bool { return os.Geteuid() != 0 }

func localFirewall(ctx context.Context) ([]Firewall, error) {
	raw, err := probe(ctx, "/usr/libexec/ApplicationFirewall/socketfilterfw", []string{"LC_ALL=C"}, "--getglobalstate")
	if err != nil {
		return nil, err
	}
	state := "unknown"
	output := strings.ToLower(string(raw))
	switch {
	case strings.Contains(output, "state = 1"), strings.Contains(output, "firewall is enabled"):
		state = "enabled"
	case strings.Contains(output, "state = 0"), strings.Contains(output, "firewall is disabled"):
		state = "disabled"
	}
	return []Firewall{{Profile: "application", State: state}}, nil
}

func localUpdates(context.Context) (*Updates, error) { return nil, errUnavailable }
