// Command aurago-dyndns is the central registrar. It is not part of a home installation.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"
)

func serve() error {
	dir := os.Getenv("CREDENTIALS_DIRECTORY")
	if !filepath.IsAbs(dir) {
		return errors.New("missing systemd credentials directory")
	}
	secret, err := os.ReadFile(filepath.Join(dir, "owner"))
	if err != nil {
		return fmt.Errorf("load owner credential: %w", err)
	}
	key := filepath.Join(dir, "update.key")
	if _, err := os.Stat(key); err != nil {
		return fmt.Errorf("load update credential: %w", err)
	}
	s, err := openRegistry("/var/lib/aurago-dyndns/hosts.db", secret)
	if err != nil {
		return err
	}
	defer s.db.Close()
	s.auth.send = sendCode
	s.publish = dnsPublisher(key)
	const socket = "/run/aurago-dyndns/http.sock"
	ln, err := net.Listen("unix", socket)
	if err != nil {
		return fmt.Errorf("listen: %w", err)
	}
	defer ln.Close()
	if err := os.Chmod(socket, 0660); err != nil {
		return err
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	srv := &http.Server{Handler: s, ReadTimeout: 8 * time.Second, WriteTimeout: 12 * time.Second, IdleTimeout: 15 * time.Second, MaxHeaderBytes: 8192}
	finished := make(chan struct{})
	go func() { s.run(ctx); close(finished) }()
	stopped := make(chan error, 1)
	go func() { stopped <- srv.Serve(ln) }()
	select {
	case <-ctx.Done():
		deadline, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if srv.Shutdown(deadline) != nil {
			_ = srv.Close()
		}
		err = <-stopped
	case err = <-stopped:
	}
	stop()
	<-finished
	if errors.Is(err, http.ErrServerClosed) {
		return nil
	}
	return err
}

func main() {
	if err := serve(); err != nil {
		slog.Error("DynDNS registrar stopped", "error", err)
		os.Exit(1)
	}
}
