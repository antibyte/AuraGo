package server

import (
	"context"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"

	"aurago/internal/desktop"
	"aurago/internal/wasbas/service"
	"aurago/internal/wbapp"
)

var wasbasApps = sync.OnceValues(wasbasApplications)

// Only the authenticated parent selects the project and any optional tools.
// A random handle binds subsequent calls to this immutable snapshot. The
// runner cannot select a different root, redefine queries or extend a grant.
type wasbasRun struct {
	dir          string
	temporary    bool
	definition   wbapp.Definition
	assets       map[string][]byte
	packageBytes int
	tools        []string
	ctx          context.Context
	stop         context.CancelFunc
}

func (s *Server) wasbasInfo() wbapp.Info {
	info := wbapp.Info{Mode: "aurago", User: "owner", Role: "admin"}
	cfg := s.ConfigSnapshot()
	if cfg == nil || !cfg.VirtualDesktop.Enabled {
		return info
	}
	caps := []string{"files.read", "database.open", "database.read", "database.named_queries"}
	if !cfg.VirtualDesktop.ReadOnly {
		caps = append(caps, "server", "files.write", "files.delete", "database.create", "database.insert", "database.update", "database.delete")
		if s.LLMClient != nil {
			caps = append(caps, "agent")
		}
		if cfg.Decisions.Enabled && s.Decisions != nil && s.Decisions.Status().Ready {
			caps = append(caps, "decisions")
		}
		if chatVoiceOutputTTSConfigured(cfg) {
			caps = append(caps, "speech")
			info.Voice = buildChatVoiceOutputTTSConfig(cfg, cfg.Server.UILanguage, s.SpeechLab).Provider
		}
		if cfg.Agent.AllowFilesystemWrite {
			if cfg.Tools.OfficeDocument.Enabled && !cfg.Tools.OfficeDocument.ReadOnly {
				caps = append(caps, "docx")
			}
			if cfg.Tools.OfficeWorkbook.Enabled && !cfg.Tools.OfficeWorkbook.ReadOnly {
				caps = append(caps, "xlsx")
			}
			if cfg.Tools.DocumentCreator.Enabled {
				caps = append(caps, "pdf")
			}
		}
	}
	info.Capabilities = caps
	return info
}
func wasbasHostAllowed(s *Server, w http.ResponseWriter, r *http.Request) bool {
	if r.Method != "POST" {
		w.WriteHeader(405)
		return false
	}
	if _, bearer := bearerCredential(r.Header.Get("Authorization")); !bearer && !checkCSRFOriginWithPolicy(r, true) {
		w.WriteHeader(403)
		return false
	}
	return requireDesktopOperation(s, w, r, desktopScopeWrite, desktopRead)
}
func registerWasBasHost(mux *http.ServeMux, s *Server) {
	var mu sync.Mutex
	runs := make(map[string]*wasbasRun)
	slots := make(chan struct{}, 8)
	mux.Handle("/api/wasbas/export", requireAdmin(s, handleWasBasExport(s)))
	mux.Handle("/api/wasbas/host/", requireAdmin(s, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !wasbasHostAllowed(s, w, r) {
			return
		}
		select {
		case slots <- struct{}{}:
			defer func() { <-slots }()
		default:
			writeWasBasError(w, 429, "busy", "")
			return
		}
		var body struct {
			wbapp.Request
			Files    []service.File `json:"files"`
			Token    string         `json:"token"`
			Root     string         `json:"root"`
			Tools    []string       `json:"tools"`
			App      string         `json:"app"`
			Revision string         `json:"revision"`
		}
		if !decodeWasBasJSON(w, r, &body, wasbasProjectBodyLimit) {
			return
		}
		action := strings.TrimPrefix(r.URL.Path, "/api/wasbas/host/")
		info := s.wasbasInfo()
		if action == "examples" {
			apps, err := wasbasApps()
			if err != nil {
				writeWasBasError(w, 500, "examples_unavailable", "")
				return
			}
			writeWasBasJSON(w, 200, apps)
			return
		}
		if action == "info" {
			writeWasBasJSON(w, 200, info)
			return
		}
		if action == "open" {
			base, ok := wasbasDesktopDir(s)
			if !ok || body.Root != "" && !validWasBasSaveRoot(body.Root) {
				writeWasBasError(w, 403, "invalid_root", "")
				return
			}
			var d wbapp.Definition
			var assets map[string][]byte
			var e error
			dir := ""
			if body.App != "" {
				if body.Root != "" || len(body.Files) != 0 || len(body.Tools) != 0 || body.Revision == "" {
					writeWasBasError(w, 400, "invalid_input", "")
					return
				}
				pkg, revision, err := readWasBasPackage(s, r, body.App)
				if err != nil || revision != body.Revision {
					writeWasBasError(w, 403, "invalid_package", "")
					return
				}
				dir = filepath.Join(base, desktop.WasBasDataDir, body.App)
				d, assets = pkg.Backend, pkg.Client.Assets
			} else {
				d, e = wbapp.Compile(r.Context(), body.Files)
				if e != nil {
					writeWasBasError(w, 400, "invalid_backend", e.Error())
					return
				}
			}
			if body.Root != "" {
				dir = filepath.Join(base, filepath.FromSlash(body.Root))
				root, e := wbapp.OpenDir(dir)
				if e != nil {
					writeWasBasError(w, 404, "invalid_root", "")
					return
				}
				st, e := root.Lstat("wasbas.json")
				root.Close()
				if e != nil || !st.Mode().IsRegular() {
					writeWasBasError(w, 404, "unsaved_project", "")
					return
				}
			} else if dir == "" {
				dir, e = os.MkdirTemp("", "wasbas-run-")
				if e != nil {
					writeWasBasError(w, 500, "storage_failed", "")
					return
				}
			}
			token := wbapp.Key()
			ctx, stop := context.WithTimeout(context.Background(), 4*time.Hour)
			session := &wasbasRun{dir: dir, temporary: body.Root == "" && body.App == "", definition: d, assets: assets, ctx: ctx, stop: stop, tools: body.Tools}
			// A large collection of installed apps must not pin the maximum
			// asset allowance in every host session for four hours.
			for _, data := range assets {
				session.packageBytes += len(data)
			}
			for _, action := range d.Actions {
				session.packageBytes += len(action.Image)
			}
			mu.Lock()
			total := session.packageBytes
			for _, active := range runs {
				total += active.packageBytes
			}
			if len(runs) >= 32 || total > 128<<20 {
				mu.Unlock()
				stop()
				if session.temporary {
					os.RemoveAll(dir)
				}
				writeWasBasError(w, 429, "busy", "")
				return
			}
			runs[token] = session
			mu.Unlock()
			context.AfterFunc(ctx, func() {
				mu.Lock()
				delete(runs, token)
				mu.Unlock()
				if session.temporary {
					os.RemoveAll(dir)
				}
			})
			writeWasBasJSON(w, 200, struct {
				wbapp.Info
				Token string `json:"token"`
			}{info, token})
			return
		}
		mu.Lock()
		run := runs[body.Token]
		mu.Unlock()
		if run == nil || run.ctx.Err() != nil {
			writeWasBasError(w, 403, "expired", "")
			return
		}
		if action == "close" {
			run.stop()
			writeWasBasJSON(w, 200, true)
			return
		}
		if action != "call" {
			w.WriteHeader(404)
			return
		}
		cap := body.Capability()
		if body.Op == "speech" && len(body.Args) == 2 {
			cap = "speech"
		}
		if !slices.Contains(info.Capabilities, cap) {
			writeWasBasJSON(w, 200, wbapp.Fail("denied"))
			return
		}
		if cap != "files.read" && cap != "database.read" && cap != "database.named_queries" && !(cap == "database.open" && !slices.Contains(info.Capabilities, "database.create")) {
			if !checkDesktopOperation(s, w, r, desktopExecute) {
				return
			}
		}
		ctx, cancel := context.WithTimeout(r.Context(), 90*time.Second)
		defer cancel()
		defer context.AfterFunc(run.ctx, cancel)()
		if cap == "server" {
			a, ok := run.definition.Actions[body.Args[0]]
			if !ok {
				writeWasBasJSON(w, 200, wbapp.Fail("unknown_action"))
				return
			}
			result := a.Run(ctx, info, body.Args[1], func(ctx context.Context, q wbapp.Request) wbapp.Reply {
				return s.wasbasDo(ctx, run, q, a.Grants)
			})
			writeWasBasJSON(w, 200, result)
			return
		}
		writeWasBasJSON(w, 200, s.wasbasDo(ctx, run, body.Request, nil))
	})))
}

func (s *Server) wasbasDo(ctx context.Context, run *wasbasRun, q wbapp.Request, grants []string) wbapp.Reply {
	info := s.wasbasInfo()
	allow := func(c string) bool {
		return slices.Contains(info.Capabilities, c) && (grants == nil || slices.Contains(grants, c))
	}
	cap := q.Capability()
	if q.Op == "speech" && len(q.Args) == 2 {
		cap = "speech"
	}
	if ctx.Err() != nil || !allow(cap) {
		return wbapp.Fail("denied")
	}
	store := wbapp.Store{Dir: run.dir, Assets: run.assets, Schema: run.definition.Schema, Allow: allow}
	if strings.HasPrefix(cap, "database.") || strings.HasPrefix(cap, "files.") {
		return store.Do(ctx, q)
	}
	return s.wasbasIntegration(ctx, run, store, q)
}
