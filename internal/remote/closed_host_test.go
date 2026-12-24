//go:build !remote_minimal

package remote

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"golang.org/x/crypto/ssh"
	"golang.org/x/crypto/ssh/knownhosts"
)

func TestSameSSHServer(t *testing.T) {
	keys := map[string]ssh.PublicKey{}
	for _, name := range []string{"nas", "attic", "authority"} {
		public, _, err := ed25519.GenerateKey(rand.Reader)
		if err != nil {
			t.Fatal(err)
		}
		if keys[name], err = ssh.NewPublicKey(public); err != nil {
			t.Fatal(err)
		}
	}
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("USERPROFILE", home)
	lines := []string{
		knownhosts.Line([]string{"10.0.0.5:22"}, keys["nas"]), knownhosts.Line([]string{"100.64.0.5:2222"}, keys["nas"]),
		knownhosts.Line([]string{"10.0.0.6:22"}, keys["attic"]),
		"@cert-authority 10.0.0.* " + strings.TrimSpace(string(ssh.MarshalAuthorizedKey(keys["authority"]))),
	}
	if err := errors.Join(os.Mkdir(filepath.Join(home, ".ssh"), 0o700), os.WriteFile(filepath.Join(home, ".ssh", "known_hosts"), []byte(strings.Join(lines, "\n")+"\n"), 0o600)); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name, a, b string
		want       bool
	}{
		{"one address", "10.0.0.5:22", "10.0.0.5:22", true},
		{"an address that is not known yet", "10.0.0.9:22", "[::ffff:10.0.0.9]:22", true},
		{"another address and port with the same key", "10.0.0.5:22", "100.64.0.5:2222", true},
		{"another machine of the same authority", "10.0.0.5:22", "10.0.0.6:22", false},
		{"another server on the same machine", "10.0.0.5:22", "10.0.0.5:2200", false},
	} {
		for _, pair := range [][2]string{{tc.a, tc.b}, {tc.b, tc.a}} {
			if got, err := sameSSHServer(t.Context(), pair[0], pair[1]); err != nil || got != tc.want {
				t.Errorf("%s: %v, %v", tc.name, got, err)
			}
		}
	}

	host := ClosedHost{Address: func(context.Context) (string, error) { return "10.0.0.5:22", nil }, Answer: "closed"}
	if err := CheckClosedAddress(t.Context(), "10.0.0.5:22"); err != nil {
		t.Errorf("nothing is closed: %v", err)
	}
	ctx := WithClosedHost(t.Context(), host)
	if err := CheckClosedAddress(ctx, "100.64.0.5:2222"); err == nil || err.Error() != "closed" {
		t.Errorf("the closed host: %v", err)
	}
	if err := os.Remove(filepath.Join(home, ".ssh", "known_hosts")); err != nil {
		t.Fatal(err)
	}
	if err := CheckClosedAddress(ctx, "10.0.0.6:22"); err == nil || !strings.Contains(err.Error(), "could not be checked") {
		t.Errorf("without known hosts: %v", err)
	}
}
