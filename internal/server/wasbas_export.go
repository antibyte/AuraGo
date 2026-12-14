package server

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"maps"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"

	"aurago/internal/security"
	"aurago/internal/wasbas/service"
	"aurago/internal/wbapp"
)

// Linked into signed release builds by scripts/make_release.ps1.
var wasbasRuntimePins string
var wbTarget = regexp.MustCompile("^(windows|darwin|linux)_(amd64|arm64)$")
var wbVersion = regexp.MustCompile("^v?[a-zA-Z0-9][a-zA-Z0-9_.-]{0,80}$")
var wbExportSlot = make(chan struct{}, 1)
var errWBRuntime = errors.New("runtime_unavailable")

func wasbasRuntime(ctx context.Context, dir, target string, network bool) ([]byte, error) {
	pins := wasbasRuntimePins
	// Local development may supply independently pinned prebuilt files only.
	if pins == "" {
		pins = os.Getenv("WASBAS_RUNTIME_PINS")
		network = false
	}
	list := strings.Split(pins, ",")
	if !wbTarget.MatchString(target) || !wbVersion.MatchString(list[0]) {
		return nil, errWBRuntime
	}
	want := ""
	for _, pair := range list[1:] {
		k, v, _ := strings.Cut(pair, "=")
		if k == target {
			want = v
		}
	}
	if len(want) != 64 {
		return nil, errWBRuntime
	}
	name := "wasbas-server_" + target
	if strings.HasPrefix(target, "windows") {
		name += ".exe"
	}
	cache := filepath.Join(dir, "wasbas-runtimes", list[0])
	if os.MkdirAll(cache, 0700) != nil {
		return nil, errWBRuntime
	}
	root, e := wbapp.OpenDir(cache)
	if e != nil {
		return nil, errWBRuntime
	}
	defer root.Close()
	const limit = 96 << 20
	if stat, e := root.Lstat(name); e == nil {
		if !stat.Mode().IsRegular() || stat.Size() > limit {
			return nil, errWBRuntime
		}
		data, e := root.ReadFile(name)
		if e != nil || len(data) == 0 || wbapp.Digest(data) != want {
			return nil, errWBRuntime
		}
		return data, nil
	}
	if !network {
		return nil, errWBRuntime
	}
	url := "https://github.com/antibyte/AuraGo/releases/download/" + list[0] + "/" + name
	req, e := http.NewRequestWithContext(ctx, "GET", url, nil)
	if e != nil {
		return nil, errWBRuntime
	}
	resp, e := security.NewPublicHTTPClient(2 * time.Minute).Do(req)
	if e != nil {
		return nil, errWBRuntime
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return nil, errWBRuntime
	}
	data, e := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	if e != nil || len(data) == 0 || len(data) > limit || wbapp.Digest(data) != want {
		return nil, errWBRuntime
	}
	tmp := ".runtime-" + wbapp.Key()
	defer root.Remove(tmp)
	if e = root.WriteFile(tmp, data, 0600); e != nil || root.Rename(tmp, name) != nil {
		return nil, errWBRuntime
	}
	return data, nil
}
func handleWasBasExport(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !wasbasHostAllowed(s, w, r) || !checkDesktopOperation(s, w, r, desktopWrite) {
			return
		}
		select {
		case wbExportSlot <- struct{}{}:
			defer func() { <-wbExportSlot }()
		default:
			writeWasBasError(w, 429, "busy", "")
			return
		}
		target := r.URL.Query().Get("target")
		if r.URL.Query().Get("format") == "native" {
			serveWasBasNative(w, r, target)
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, wbapp.MaxPage+wasbasProjectBodyLimit+4096)
		reader, e := r.MultipartReader()
		if !wbTarget.MatchString(target) || e != nil {
			writeWasBasError(w, 400, "invalid_export", "")
			return
		}
		read := func(name string, maxBytes int64) []byte {
			part, e := reader.NextPart()
			if e != nil || part.FormName() != name {
				return nil
			}
			data, e := io.ReadAll(io.LimitReader(part, maxBytes+1))
			if e != nil || int64(len(data)) > maxBytes {
				return nil
			}
			return data
		}
		var files []service.File
		if json.Unmarshal(read("files", wasbasProjectBodyLimit), &files) != nil {
			writeWasBasError(w, 400, "invalid_files", "")
			return
		}
		d, e := wbapp.Compile(r.Context(), files)
		if e != nil {
			writeWasBasError(w, 400, "invalid_backend", e.Error())
			return
		}
		page := read("page", wbapp.MaxPage)
		if _, e = reader.NextPart(); e != io.EOF {
			writeWasBasError(w, 400, "invalid_export", "")
			return
		}
		pack, e := wbapp.Pack(page, d)
		if e != nil {
			writeWasBasError(w, 400, "invalid_package", "")
			return
		}
		cfg := s.ConfigSnapshot()
		if cfg == nil || !cfg.VirtualDesktop.Enabled {
			w.WriteHeader(403)
			return
		}
		binary, e := wasbasRuntime(r.Context(), cfg.Directories.DataDir, target, cfg.Agent.AllowNetworkRequests)
		if e != nil {
			writeWasBasError(w, 503, "runtime_unavailable", "")
			return
		}
		grants := map[string]bool{}
		for _, a := range d.Actions {
			for _, c := range a.Grants {
				if len(c) < 48 && regexp.MustCompile("^[a-z_.]+$").MatchString(c) {
					grants[c] = true
				}
			}
		}
		w.Header().Set("Content-Type", "application/zip")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Disposition", "attachment; filename=WasBas.zip")
		w.Header().Set("X-WasBas-SHA256", wbapp.Digest(pack))
		w.Header().Set("X-WasBas-Grants", strings.Join(slices.Sorted(maps.Keys(grants)), ", "))
		if e = wbapp.Download(w, strings.HasPrefix(target, "windows_"), binary, pack); e != nil && s.Logger != nil {
			s.Logger.Warn("WasBas export interrupted")
		}
	}
}
