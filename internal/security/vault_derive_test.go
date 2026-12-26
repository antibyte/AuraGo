package security

import (
	"bytes"
	"encoding/hex"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestVaultDeriveKey(t *testing.T) {
	folder := t.TempDir()
	derive := func(master, file, label string) []byte {
		t.Helper()
		vault, err := NewVault(master, filepath.Join(folder, file))
		if err != nil {
			t.Fatal(err)
		}
		key, err := vault.DeriveKey(label)
		if err != nil || len(key) != 32 {
			t.Fatalf("%d bytes, %v", len(key), err)
		}
		return key
	}
	one, two := strings.Repeat("d1", 32), strings.Repeat("d2", 32)
	key := derive(one, "a.bin", "drafts")
	if !bytes.Equal(key, derive(one, "b.bin", "drafts")) {
		t.Error("the same master key and label gave another key")
	}
	if bytes.Equal(key, derive(two, "a.bin", "drafts")) || bytes.Equal(key, derive(one, "a.bin", "drafts 2")) {
		t.Error("another master key or label gave the same key")
	}
	if hex.EncodeToString(key) == one {
		t.Error("the master key itself was handed out")
	}
	// HKDF with SHA-256 and no salt (RFC 5869): a changed way to derive would lose what is encrypted.
	if got := hex.EncodeToString(key); got != "44acf161309ceddfd51cf61590329b4f3f58557826c8f169c9e7bdb23b09e630" {
		t.Errorf("the key is %s", got)
	}
	if files, err := os.ReadDir(folder); err != nil || len(files) > 0 {
		t.Errorf("deriving has written %v, %v", files, err)
	}
	vault, err := NewVault(one, filepath.Join(folder, "a.bin"))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := vault.DeriveKey(""); err == nil {
		t.Error("a key without a purpose")
	}
}
