package main

import (
	"bytes"
	"encoding/json"
	"slices"
	"strings"
	"testing"

	"aurago/internal/diskmanagement"
)

func TestDiskSetupPolicy(t *testing.T) {
	digest := strings.Repeat("a", 64)
	body := `{"client_identity":"5","mount_root":"/tmp","published_paths":["/home"],"drive_letters":"W","protected_paths":["/custom"],"token_sha256":"` + digest + `"}`
	var out bytes.Buffer
	if err := writeSetupPolicy(strings.NewReader(body), &out, "42", "/app"); err != nil {
		t.Fatal(err)
	}
	var policy diskmanagement.HostConfig
	if err := json.Unmarshal(out.Bytes(), &policy); err != nil {
		t.Fatal(err)
	}
	if policy.ClientIdentity != "42" || policy.MountRoot != "/mnt/aurago" || policy.TokenSHA256 != digest || len(policy.PublishedPaths) != 0 || policy.DriveLetters != "" {
		t.Fatal("client changed privileged policy")
	}
	for _, path := range []string{"/app", "/custom", "/etc/aurago", "/etc/aurago-disk-service", "/var/lib/aurago-disk-service"} {
		if !slices.Contains(policy.ProtectedPaths, path) {
			t.Errorf("missing %q", path)
		}
	}
	for _, invalid := range []string{body + "{}", strings.Repeat(" ", 16384) + body, strings.Replace(body, "/custom", "relative", 1), strings.Replace(body, digest, "bad", 1)} {
		out.Reset()
		if err := writeSetupPolicy(strings.NewReader(invalid), &out, "42", "/app"); err == nil || out.Len() != 0 {
			t.Fatal("accepted invalid policy input")
		}
	}
}
