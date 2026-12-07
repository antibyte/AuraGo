package server

import (
	"context"
	"errors"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"

	"aurago/internal/diskmanagement"
	"aurago/internal/security"
)

const desktopDiskRoute = "/api/desktop/disk-management"

// A negative count is an exclusive mount operation. File requests hold a lease
// through the last read or publication on the mounted filesystem.
type desktopDiskMountUse struct {
	mu    sync.Mutex
	users map[string]int
}

func (u *desktopDiskMountUse) acquire(id string, exclusive bool) (func(), bool) {
	u.mu.Lock()
	defer u.mu.Unlock()
	n := u.users[id]
	if n < 0 || exclusive && n > 0 {
		return nil, false
	}
	if u.users == nil {
		u.users = make(map[string]int)
	}
	if exclusive {
		u.users[id] = -1
	} else {
		u.users[id] = n + 1
	}
	return func() {
		u.mu.Lock()
		if u.users[id] <= 1 {
			delete(u.users, id)
		} else {
			u.users[id]--
		}
		u.mu.Unlock()
	}, true
}

func (s *Server) diskDesktopState() (code string, writable bool) {
	cfg := s.ConfigSnapshot()
	if cfg == nil || !cfg.VirtualDesktop.Enabled {
		return "disk_disabled", false
	}
	if cfg.Runtime.IsDocker || !diskmanagement.Supported() {
		return string(diskmanagement.Unsupported), false
	}
	if !cfg.VirtualDesktop.DiskManagementEnabled {
		return "disk_disabled", false
	}
	return "", !cfg.VirtualDesktop.ReadOnly
}

func (s *Server) diskRequestAllowed(r *http.Request, write bool) bool {
	if !requestHasAdmin(s, r) || !desktopWSAuthorizationValid(s, r, desktopScopeAdmin) {
		return false
	}
	_, bearer := bearerCredential(r.Header.Get("Authorization"))
	cfg := s.ConfigSnapshot()
	if cfg == nil {
		return false
	}
	if !bearer && !cfg.Auth.Enabled {
		peer, _, _ := net.SplitHostPort(r.RemoteAddr)
		host := r.Host
		if h, _, err := net.SplitHostPort(host); err == nil {
			host = h
		}
		if !net.ParseIP(peer).IsLoopback() || !diskLoopbackHost(host) || !diskLoopbackHost(cfg.Server.Host) ||
			cfg.Server.HTTPS.BehindProxy {
			return false
		}
	}
	return !write || (bearer || r.Header.Get("Origin") != "") && sameOriginOrNoOrigin(r)
}

func diskLoopbackHost(host string) bool {
	return strings.EqualFold(host, "localhost") || net.ParseIP(strings.Trim(host, "[]")).IsLoopback()
}

func (s *Server) callDiskService(ctx context.Context, req diskmanagement.Request, write bool) (diskmanagement.Reply, error) {
	if code, writable := s.diskDesktopState(); code != "" {
		return diskmanagement.Reply{}, diskmanagement.Failure(code)
	} else if write && !writable {
		return diskmanagement.Reply{}, diskmanagement.ReadOnly
	}
	if s.Vault == nil {
		return diskmanagement.Reply{}, diskmanagement.Unavailable
	}
	token, err := s.Vault.ReadSecret(diskmanagement.VaultKey)
	if err != nil || token == "" {
		return diskmanagement.Reply{}, diskmanagement.PairingRequired
	}
	if len(token) != 64 {
		return diskmanagement.Reply{}, diskmanagement.PairingRejected
	}
	security.RegisterSensitive(token)
	return diskmanagement.Call(ctx, token, req)
}

func (s *Server) handleDesktopDisks(w http.ResponseWriter, r *http.Request) {
	write := r.Method != http.MethodGet
	if !requireDesktopOperation(s, w, r, desktopScopeAdmin, desktopMethodOperation(r.Method)) {
		return
	}
	if !s.diskRequestAllowed(r, write) {
		diskDesktopError(w, diskmanagement.Protected)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	if r.URL.Path == desktopDiskRoute && !write {
		reason, writable := s.diskDesktopState()
		var reply diskmanagement.Reply
		if reason == "" {
			var err error
			reply, err = s.callDiskService(r.Context(), diskmanagement.Request{Action: "snapshot"}, false)
			if err != nil {
				reason = diskDesktopCode(err)
				if err == diskmanagement.PairingRequired && !diskmanagement.Reachable(r.Context()) {
					reason = string(diskmanagement.Unavailable)
				}
			}
		}
		writeJSON(w, map[string]any{"inventory": reply.Snapshot, "reason": reason, "writable": reason == "" && writable})
		return
	}
	parts := strings.Split(strings.TrimPrefix(r.URL.Path, desktopDiskRoute+"/"), "/")
	if parts[0] != "mounts" || len(parts) > 3 || len(parts) >= 2 && !validDesktopMountID(parts[1]) {
		w.WriteHeader(http.StatusNotFound)
		return
	}
	var body struct {
		Revision   uint64                    `json:"revision"`
		Assignment diskmanagement.Assignment `json:"assignment"`
	}
	var req diskmanagement.Request
	switch {
	case len(parts) == 1 && r.Method == http.MethodPost:
		req.Action = "create"
	case len(parts) == 2 && r.Method == http.MethodPatch:
		req.Action, req.ID = "update", parts[1]
	case len(parts) == 2 && r.Method == http.MethodDelete:
		req.Action, req.ID = "delete", parts[1]
	case len(parts) == 3 && r.Method == http.MethodPost && (parts[2] == "mount" || parts[2] == "unmount"):
		req.Action, req.ID = parts[2], parts[1]
	default:
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	if err := decodeDesktopJSON(w, r, &body, 8192); err != nil {
		diskDesktopError(w, diskmanagement.Invalid)
		return
	}
	req.Revision, req.Assignment = body.Revision, body.Assignment
	if req.Action == "mount" || req.Action == "unmount" {
		release, ok := s.diskMountUse.acquire(req.ID, true)
		if !ok {
			diskDesktopError(w, diskmanagement.Busy)
			return
		}
		defer release()
	}
	reply, err := s.callDiskService(r.Context(), req, true)
	if err != nil {
		diskDesktopError(w, err)
		return
	}
	writeJSON(w, reply)
}

func validDesktopMountID(id string) bool {
	if len(id) != 26 {
		return false
	}
	for _, c := range id {
		if (c < 'A' || c > 'Z') && (c < '2' || c > '7') {
			return false
		}
	}
	return true
}

func diskDesktopCode(err error) string {
	var failure diskmanagement.Failure
	if errors.As(err, &failure) {
		return string(failure)
	}
	return string(diskmanagement.Unavailable)
}

func diskDesktopError(w http.ResponseWriter, err error) {
	status := http.StatusServiceUnavailable
	switch err {
	case diskmanagement.Invalid:
		status = http.StatusBadRequest
	case diskmanagement.NotFound:
		status = http.StatusNotFound
	case diskmanagement.Protected, diskmanagement.ReadOnly:
		status = http.StatusForbidden
	case diskmanagement.Conflict, diskmanagement.Busy, diskmanagement.Uncertain:
		status = http.StatusConflict
	}
	jsonError(w, diskDesktopCode(err), status)
}

func (s *Server) mountDesktopDisksAtStartup(parent context.Context) {
	if code, writable := s.diskDesktopState(); code != "" || !writable {
		return
	}
	ctx, cancel := context.WithTimeout(parent, 2*time.Minute)
	defer cancel()
	reply, err := s.callDiskService(ctx, diskmanagement.Request{Action: "snapshot"}, false)
	if err != nil || reply.Snapshot == nil {
		return
	}
	for _, m := range reply.Snapshot.Mounts {
		if !m.AutoMount || m.Status != "idle" || m.Kind == "existing" {
			continue
		}
		release, ok := s.diskMountUse.acquire(m.ID, true)
		if !ok {
			continue
		}
		grant, done, err := s.beginDesktopRun(ctx)
		if err == nil {
			_, _ = s.callDiskService(grant, diskmanagement.Request{Action: "mount", ID: m.ID, Revision: m.Revision}, true)
			done()
		}
		release()
	}
}
