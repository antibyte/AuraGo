package setup

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"testing"

	"aurago/internal/config"
	"aurago/internal/diskmanagement"
	"aurago/internal/security"
)

func TestDiskSetupConsent(t *testing.T) {
	for _, test := range []struct {
		mode, answer                                string
		managed, declined, install, decline, prompt bool
	}{
		{"ask", "ja\n", false, false, true, false, true},
		{"ask", "\n", false, false, false, true, true},
		{"ask", "n\n", false, false, false, true, true},
		{"ask", "", false, false, false, false, true},
		{"ask", "y\n", false, true, false, false, false},
		{"ask", "", true, false, true, false, false},
		{"maintain", "yes\n", false, false, false, false, false},
		{"maintain", "", true, false, true, false, false},
		{"enable", "", false, true, true, false, false},
	} {
		var out bytes.Buffer
		install, decline := diskConsent(test.mode, test.managed, test.declined, strings.NewReader(test.answer), &out)
		if install != test.install || decline != test.decline || (out.Len() != 0) != test.prompt {
			t.Errorf("wrong decision for %+v", test)
		}
	}
	if a, b := diskConsent("ask", false, false, nil, nil); a || b {
		t.Fatal("no terminal must not imply a decision")
	}
}

func TestDiskSetupPins(t *testing.T) {
	old := diskServicePins
	t.Cleanup(func() { diskServicePins = old })
	b := []byte("test broker")
	name := "aurago-disk-service_" + runtime.GOOS + "_" + runtime.GOARCH
	if runtime.GOOS == "windows" {
		name += ".exe"
	}
	dir := t.TempDir()
	path := filepath.Join(dir, name)
	if err := os.WriteFile(path, b, 0600); err != nil {
		t.Fatal(err)
	}
	digest := fmt.Sprintf("%x", sha256.Sum256(b))
	for _, pins := range []string{"", "v1,other=" + digest, "v1," + runtime.GOOS + "_" + runtime.GOARCH + "=" + strings.Repeat("0", 64)} {
		diskServicePins = pins
		if _, err := diskBinary(t.Context(), dir); err == nil {
			t.Fatal("accepted missing, wrong-platform or wrong-digest pin")
		}
	}
	diskServicePins = "v1," + runtime.GOOS + "_" + runtime.GOARCH + "=" + digest
	if got, err := diskBinary(t.Context(), dir); err != nil || !bytes.Equal(got, b) {
		t.Fatalf("offline release: %v", err)
	}
	diskServicePins = strings.TrimPrefix(diskServicePins, "v1")
	if _, err := diskBinary(t.Context(), dir); err == nil {
		t.Fatal("source build used an unrelated release binary")
	}
	if err := os.Rename(path, path+"."+digest); err != nil {
		t.Fatal(err)
	}
	if got, err := diskBinary(t.Context(), dir); err != nil || !bytes.Equal(got, b) {
		t.Fatalf("source build: %v", err)
	}
}

func TestDiskSetupVaultPairing(t *testing.T) {
	if !diskmanagement.Supported() || runningInDocker() {
		t.Skip("requires native disk support")
	}
	root := t.TempDir()
	path := filepath.Join(root, "config.yaml")
	initial := []byte("# untouched\nserver:\n  host: 127.0.0.1\ndirectories:\n  data_dir: custom\n  workspace_dir: jobs\nvirtual_desktop:\n  enabled: true\n  readonly: true\n  disk_management_enabled: false # preserve\n")
	if err := os.WriteFile(path, initial, 0600); err != nil {
		t.Fatal(err)
	}
	key := strings.Repeat("be", 32)
	open := func(create bool) (diskClient, error) {
		return openDiskClient(path, key, "123", filepath.Join(root, "mnt"), create)
	}
	if _, err := open(false); err == nil {
		t.Fatal("unattended update created a new pairing")
	}
	c, err := open(true)
	if err != nil {
		t.Fatal(err)
	}
	vault, err := security.NewVault(key, filepath.Join(root, "custom", "vault.bin"))
	if err != nil {
		t.Fatal(err)
	}
	secret, err := vault.ReadSecret(diskmanagement.VaultKey)
	if err != nil {
		t.Fatal(err)
	}
	raw, err := hex.DecodeString(secret)
	if err != nil || len(raw) != 32 || c.policy.TokenSHA256 != fmt.Sprintf("%x", sha256.Sum256([]byte(secret))) {
		t.Fatal("bad pairing digest")
	}
	if ok, err := vault.AgentCanReadSecret(diskmanagement.VaultKey); err != nil || ok {
		t.Fatal("pairing key must stay hidden")
	}
	data, err := json.Marshal(c.policy)
	if err != nil || bytes.Contains(data, []byte(secret)) || bytes.Contains(data, []byte(key)) || len(c.policy.PublishedPaths) != 0 {
		t.Fatal("unsafe host policy")
	}
	for _, p := range []string{root, filepath.Join(root, "custom"), filepath.Join(root, "jobs")} {
		if !slices.Contains(c.policy.ProtectedPaths, p) {
			t.Errorf("missing protected path %q", p)
		}
	}
	for _, create := range []bool{false, true} {
		again, err := open(create)
		if err != nil || again.token != secret {
			t.Fatal("pairing was not preserved")
		}
	}
	if _, err := openDiskClient(path, strings.Repeat("cc", 32), "123", root, true); err == nil {
		t.Fatal("wrong Vault master key accepted")
	}
	if err := vault.WriteUserSecret(diskmanagement.VaultKey, "invalid", true); err != nil {
		t.Fatal(err)
	}
	if _, err := open(true); !errors.Is(err, diskmanagement.PairingRejected) {
		t.Fatal("bad existing pairing overwritten")
	}
	if got, err := os.ReadFile(path); err != nil || !bytes.Equal(got, initial) {
		t.Fatal("setup enabled feature without a successful probe")
	}
	if err := config.EnableDiskManagement(path); err != nil {
		t.Fatal(err)
	}
	cfg, err := config.LoadReadOnly(path)
	if err != nil || !cfg.VirtualDesktop.DiskManagementEnabled || !cfg.VirtualDesktop.ReadOnly {
		t.Fatal("toggle did not round-trip")
	}
	out, err := os.ReadFile(path)
	if err != nil || !bytes.Contains(out, []byte("true # preserve")) || !bytes.Contains(out, []byte("# untouched")) || bytes.Contains(out, []byte(secret)) {
		t.Fatal("unrelated YAML changed or secret exposed")
	}
}
