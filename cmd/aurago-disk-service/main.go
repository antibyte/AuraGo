// aurago-disk-service is the optional host-local broker for Desktop mount operations.
package main

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"log"
	"os"
	"path/filepath"
	"runtime"
	"strconv"

	"aurago/internal/diskmanagement"
)

func main() {
	configPath := flag.String("config", "", "absolute path to the host-owned disk service configuration")
	statePath := flag.String("state", "", "absolute path to the host-owned assignment state")
	setupUID := flag.String("setup-policy", "", "emit initial Linux host policy for this UID and AuraGo --config")
	flag.Parse()
	if *setupUID != "" {
		if runtime.GOOS != "linux" || !filepath.IsAbs(*configPath) || *statePath != "" {
			log.Fatal("expected Linux setup with an absolute AuraGo config path")
		}
		if err := writeSetupPolicy(os.Stdin, os.Stdout, *setupUID, filepath.Dir(*configPath)); err != nil {
			log.Fatal(err)
		}
		return
	}
	if !filepath.IsAbs(*configPath) || !filepath.IsAbs(*statePath) || *configPath == *statePath {
		log.Fatal("disk service needs distinct absolute config and state paths")
	}
	cfg, err := diskmanagement.LoadHostConfig(*configPath)
	if err != nil {
		log.Fatal(err)
	}
	if err = run(func(ctx context.Context) error { return diskmanagement.Serve(ctx, cfg, *statePath) }); err != nil {
		log.Fatal(err)
	}
}

// The unprivileged client may supply a digest and extra exclusions only.
func writeSetupPolicy(in io.Reader, out io.Writer, uid, root string) error {
	var input diskmanagement.HostConfig
	data, err := io.ReadAll(io.LimitReader(in, 16385))
	if err != nil || len(data) > 16384 || json.Unmarshal(data, &input) != nil {
		return fmt.Errorf("invalid disk setup response")
	}
	if _, err := strconv.ParseUint(uid, 10, 32); err != nil {
		return fmt.Errorf("invalid service UID")
	}
	if digest, err := hex.DecodeString(input.TokenSHA256); err != nil || len(digest) != 32 {
		return fmt.Errorf("invalid pairing digest")
	}
	cfg := diskmanagement.HostConfig{
		ClientIdentity: uid, MountRoot: "/mnt/aurago", TokenSHA256: input.TokenSHA256,
		ProtectedPaths: []string{root, "/etc/aurago", "/etc/aurago-disk-service", "/var/lib/aurago-disk-service"},
	}
	for _, path := range input.ProtectedPaths {
		if !filepath.IsAbs(path) {
			return fmt.Errorf("expected absolute protected paths")
		}
		if path != root {
			cfg.ProtectedPaths = append(cfg.ProtectedPaths, path)
		}
	}
	return json.NewEncoder(out).Encode(cfg)
}
