package setup

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"

	"aurago/internal/config"
	"aurago/internal/diskmanagement"
	"aurago/internal/security"
)

type diskClient struct {
	policy     diskmanagement.HostConfig
	token      string
	configPath string
}

// DiskClientStep handles the private Linux installer pipe without starting the server.
func DiskClientStep(path, step string) error {
	if runtime.GOOS != "linux" || (step != "prepare" && step != "check" && step != "activate") {
		return errors.New("invalid pairing step")
	}
	data, err := io.ReadAll(io.LimitReader(os.Stdin, 257))
	if err != nil || len(data) > 256 {
		return errors.New("invalid service credential file")
	}
	key := strings.TrimPrefix(strings.TrimSpace(string(data)), "AURAGO_MASTER_KEY=")
	c, err := openDiskClient(path, key, strconv.Itoa(os.Geteuid()), "/mnt/aurago", step == "prepare")
	if err != nil {
		return err
	}
	if step == "prepare" {
		return json.NewEncoder(os.Stdout).Encode(c.policy)
	}
	return c.confirm(step == "activate")
}

// This runs as the AuraGo account. Only the digest crosses into host policy.
func openDiskClient(path, masterKey, identity, mountRoot string, create bool) (diskClient, error) {
	var client diskClient
	cfg, err := config.LoadReadOnly(path)
	if err != nil {
		return client, fmt.Errorf("read disk client configuration: %w", err)
	}
	if cfg.Runtime.IsDocker || !diskmanagement.Supported() || create && !cfg.VirtualDesktop.Enabled {
		return client, errors.New("disk management requires an enabled native Virtual Desktop")
	}
	if file := os.Getenv("AURAGO_MASTER_KEY_FILE"); masterKey == "" && file != "" {
		masterKey, err = security.ReadMasterKeyFile(file)
		if err != nil {
			return client, err
		}
	}
	if masterKey == "" {
		masterKey = readEnvKey(filepath.Join(filepath.Dir(cfg.ConfigPath), ".env"), "AURAGO_MASTER_KEY")
	}
	security.RegisterSensitive(masterKey)
	dir := cfg.Directories.DataDir
	if !filepath.IsAbs(dir) || !isValidMasterKeyHex(masterKey) {
		return client, errors.New("check the AuraGo data directory and master key before pairing")
	}
	if create {
		if err := os.MkdirAll(dir, 0750); err != nil {
			return client, err
		}
	}
	vault, err := security.NewVault(masterKey, filepath.Join(dir, "vault.bin"))
	if err != nil {
		return client, fmt.Errorf("open disk pairing vault: %w", err)
	}
	token, err := vault.ReadSecret(diskmanagement.VaultKey)
	if errors.Is(err, security.ErrSecretNotFound) && create {
		var key [32]byte
		if _, err = rand.Read(key[:]); err != nil {
			return client, err
		}
		token = hex.EncodeToString(key[:])
		err = vault.WriteUserSecret(diskmanagement.VaultKey, token, false)
	}
	if err != nil {
		return client, fmt.Errorf("read or create disk pairing key: %w", err)
	}
	security.RegisterSensitive(token)
	if raw, err := hex.DecodeString(token); err != nil || len(raw) != 32 {
		return client, diskmanagement.PairingRejected
	}
	client.token = token
	client.configPath = cfg.ConfigPath
	host := &client.policy
	host.ClientIdentity = identity
	host.MountRoot = mountRoot
	host.TokenSHA256 = fmt.Sprintf("%x", sha256.Sum256([]byte(token)))
	host.ProtectedPaths = []string{filepath.Dir(cfg.ConfigPath), dir, cfg.VirtualDesktop.WorkspaceDir}
	if cfg.Directories.WorkspaceDir != "" {
		host.ProtectedPaths = append(host.ProtectedPaths, cfg.Directories.WorkspaceDir)
	}
	return client, nil
}

func (c diskClient) confirm(activate bool) error {
	ctx, cancel := context.WithTimeout(context.Background(), 35*time.Second)
	defer cancel()
	for !diskmanagement.Reachable(ctx) {
		select {
		case <-ctx.Done():
			return diskmanagement.Unavailable
		case <-time.After(200 * time.Millisecond):
		}
	}
	reply, err := diskmanagement.Call(ctx, c.token, diskmanagement.Request{Action: "snapshot"})
	if err != nil {
		return fmt.Errorf("check disk service pairing: %w", err)
	}
	if reply.Snapshot == nil {
		return diskmanagement.Unavailable
	}
	if activate {
		return config.EnableDiskManagement(c.configPath)
	}
	return nil
}
