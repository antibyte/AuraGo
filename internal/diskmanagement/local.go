package diskmanagement

import (
	"bytes"
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const (
	ServiceName = "AuraGoDiskService"
	protocol    = "/v1/disks"
	opTimeout   = 25 * time.Second
)

func recoveryContext() (context.Context, context.CancelFunc) {
	return context.WithTimeout(context.Background(), 8*time.Second)
}

func LoadHostConfig(path string) (HostConfig, error) {
	var cfg HostConfig
	f, err := os.Open(path)
	if err != nil {
		return cfg, err
	}
	defer f.Close()
	if err = decode(io.LimitReader(f, 32769), &cfg); err != nil {
		return cfg, err
	}
	if raw, err := hex.DecodeString(cfg.TokenSHA256); err != nil || len(raw) != sha256.Size {
		return cfg, fmt.Errorf("invalid disk service token digest")
	}
	if cfg.ClientIdentity == "" || len(cfg.ProtectedPaths) == 0 || !filepath.IsAbs(cfg.MountRoot) ||
		filepath.Dir(filepath.Clean(cfg.MountRoot)) == filepath.Clean(cfg.MountRoot) {
		return cfg, fmt.Errorf("disk service needs a client, a dedicated mount root and protected installation paths")
	}
	real, err := filepath.EvalSymlinks(cfg.MountRoot)
	if err != nil || !samePath(real, cfg.MountRoot) {
		return cfg, fmt.Errorf("mount root must be a canonical local directory")
	}
	info, err := os.Stat(real)
	if err != nil || !info.IsDir() {
		return cfg, fmt.Errorf("mount root must exist")
	}
	if err = validateMountRoot(real); err != nil {
		return cfg, fmt.Errorf("mount root must be protected by the host administrator: %w", err)
	}
	for _, path := range cfg.ProtectedPaths {
		if !filepath.IsAbs(path) || withinPath(path, real) || withinPath(real, path) {
			return cfg, fmt.Errorf("mount root overlaps a protected path")
		}
	}
	for _, path := range cfg.PublishedPaths {
		if !filepath.IsAbs(path) {
			return cfg, fmt.Errorf("published paths must be absolute")
		}
	}
	for _, letter := range cfg.DriveLetters {
		if letter < 'D' || letter > 'Z' {
			return cfg, fmt.Errorf("drive letters must be in D through Z")
		}
	}
	return cfg, nil
}

func Serve(ctx context.Context, cfg HostConfig, statePath string) error {
	m, err := OpenManager(cfg, statePath)
	if err != nil {
		return err
	}
	listener, err := listenLocal(cfg)
	if err != nil {
		return err
	}
	defer listener.Close()
	h := &http.Server{
		Handler: m.handler(), ReadHeaderTimeout: 3 * time.Second, ReadTimeout: 5 * time.Second,
		WriteTimeout: opTimeout + 10*time.Second, MaxHeaderBytes: 4096,
	}
	stop := context.AfterFunc(ctx, func() {
		// Stop admitting work, then allow an in-progress operation to record its receipt.
		shutdown, cancel := context.WithTimeout(context.Background(), opTimeout+10*time.Second)
		defer cancel()
		if h.Shutdown(shutdown) != nil {
			_ = h.Close()
		}
	})
	defer stop()
	err = h.Serve(listener)
	if errors.Is(err, http.ErrServerClosed) {
		m.mu.Lock()
		m.mu.Unlock()
		return nil
	}
	return err
}

func (m *Manager) handler() http.Handler {
	expected, _ := hex.DecodeString(m.config.TokenSHA256)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.URL.Path != protocol {
			http.NotFound(w, r)
			return
		}
		token, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		actual := sha256.Sum256([]byte(token))
		if !ok || len(token) != 64 || subtle.ConstantTimeCompare(expected, actual[:]) != 1 {
			w.WriteHeader(http.StatusForbidden)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), opTimeout)
		defer cancel()
		var req Request
		body := http.MaxBytesReader(w, r.Body, 8192)
		if err := decode(body, &req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		reply, err := m.Call(ctx, req)
		if err != nil {
			reply = Reply{Error: failureCode(err)}
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(reply)
	})
}

var localHTTP = &http.Client{
	Timeout: opTimeout + 10*time.Second,
	Transport: &http.Transport{
		DialContext: dialLocal, DisableKeepAlives: true,
	},
	CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
}

// Reachable checks the verified local peer without sending a credential or
// asking the service to enumerate drives.
func Reachable(ctx context.Context) bool {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	conn, err := dialLocal(ctx, "", "")
	if err != nil {
		return false
	}
	_ = conn.Close()
	return true
}

func Call(ctx context.Context, token string, req Request) (Reply, error) {
	if len(token) != 64 {
		return Reply{}, PairingRejected
	}
	if _, err := hex.DecodeString(token); err != nil {
		return Reply{}, PairingRejected
	}
	data, err := json.Marshal(req)
	if err != nil {
		return Reply{}, Invalid
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, "http://disk-service.local"+protocol, bytes.NewReader(data))
	if err != nil {
		return Reply{}, err
	}
	request.Header.Set("Authorization", "Bearer "+token)
	request.Header.Set("Content-Type", "application/json")
	res, err := localHTTP.Do(request)
	if err != nil {
		return Reply{}, Unavailable
	}
	defer res.Body.Close()
	if res.StatusCode == http.StatusForbidden {
		return Reply{}, PairingRejected
	}
	if res.StatusCode != http.StatusOK {
		return Reply{}, Unavailable
	}
	var reply Reply
	if err = decode(io.LimitReader(res.Body, 2<<20), &reply); err != nil {
		return Reply{}, Unavailable
	}
	if reply.Error != "" {
		return Reply{}, Failure(reply.Error)
	}
	return reply, nil
}
