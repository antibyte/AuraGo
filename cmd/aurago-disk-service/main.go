// aurago-disk-service is the optional host-local broker for Desktop mount operations.
package main

import (
	"context"
	"flag"
	"log"
	"path/filepath"

	"aurago/internal/diskmanagement"
)

func main() {
	configPath := flag.String("config", "", "absolute path to the host-owned disk service configuration")
	statePath := flag.String("state", "", "absolute path to the host-owned assignment state")
	flag.Parse()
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
