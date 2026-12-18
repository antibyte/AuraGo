package server

import (
	"net/http"
	"path/filepath"
	"sync"

	"aurago/internal/wasbas/models"
)

// wasbasModelStore holds the model store of the current data directory. It is created on the
// first request and replaced when the data directory changes.
type wasbasModelStore struct {
	mu    sync.Mutex
	dir   string
	store *models.Store
}

// wasbasModelStore returns the store below <DataDir>/wasbas-models, or nil without a data
// directory. wasbasModelFetch is the test seam; nil means the public HTTP client.
func (s *Server) wasbasModelStore(dataDir string) *models.Store {
	if dataDir == "" {
		return nil
	}
	dir := filepath.Join(dataDir, "wasbas-models")
	m := &s.wasbasModels
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.store == nil || m.dir != dir {
		m.store = models.NewStore(dir, s.wasbasModelFetch)
		m.dir = dir
	}
	return m.store
}

func registerWasBasModels(mux *http.ServeMux, s *Server) {
	mux.Handle("/api/wasbas/models", requireAdmin(s, handleWasBasModelList(s)))
	mux.Handle("/api/wasbas/models/download", requireAdmin(s, handleWasBasModelDownload(s)))
	mux.Handle("/api/wasbas/models/file", requireAdmin(s, handleWasBasModelFile(s)))
}

// handleWasBasModelList serves GET /api/wasbas/models: the state of every catalogue model and
// whether downloads are allowed.
func handleWasBasModelList(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			w.Header().Set("Allow", http.MethodGet)
			writeWasBasError(w, http.StatusMethodNotAllowed, "method_not_allowed", "")
			return
		}
		if !requireDesktopOperation(s, w, r, desktopScopeRead, desktopRead) {
			return
		}
		cfg := s.ConfigSnapshot()
		store := (*models.Store)(nil)
		downloads := false
		if cfg != nil {
			store = s.wasbasModelStore(cfg.Directories.DataDir)
			downloads = cfg.Agent.AllowNetworkRequests
		}
		list := []models.Status{}
		if store != nil {
			list = store.StatusAll()
		}
		writeWasBasJSON(w, http.StatusOK, map[string]any{"models": list, "downloads": downloads})
	}
}

// handleWasBasModelDownload serves POST /api/wasbas/models/download {"name"}. Only a catalogue
// name selects what is fetched; the URL is the pinned one of the catalogue.
func handleWasBasModelDownload(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !wasbasHostAllowed(s, w, r) || !checkDesktopOperation(s, w, r, desktopWrite) {
			return
		}
		cfg := s.ConfigSnapshot()
		if cfg == nil || !cfg.Agent.AllowNetworkRequests {
			writeWasBasError(w, http.StatusForbidden, "network_denied", "")
			return
		}
		var body struct {
			Name string `json:"name"`
		}
		if !decodeWasBasJSON(w, r, &body, 4096) {
			return
		}
		if _, ok := models.Lookup(body.Name); !ok {
			writeWasBasError(w, http.StatusBadRequest, "unknown_model", "")
			return
		}
		store := s.wasbasModelStore(cfg.Directories.DataDir)
		if store == nil {
			writeWasBasError(w, http.StatusServiceUnavailable, "models_unavailable", "")
			return
		}
		writeWasBasJSON(w, http.StatusAccepted, map[string]bool{"started": store.Start(body.Name)})
	}
}

// handleWasBasModelFile serves GET /api/wasbas/models/file?name=: the bytes of a verified model.
func handleWasBasModelFile(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			w.Header().Set("Allow", http.MethodGet)
			writeWasBasError(w, http.StatusMethodNotAllowed, "method_not_allowed", "")
			return
		}
		if !requireDesktopOperation(s, w, r, desktopScopeRead, desktopRead) {
			return
		}
		m, ok := models.Lookup(r.URL.Query().Get("name"))
		cfg := s.ConfigSnapshot()
		if !ok || cfg == nil {
			writeWasBasError(w, http.StatusNotFound, "not_found", "")
			return
		}
		store := s.wasbasModelStore(cfg.Directories.DataDir)
		if store == nil {
			writeWasBasError(w, http.StatusNotFound, "not_found", "")
			return
		}
		f, err := store.Open(m.Name)
		if err != nil {
			writeWasBasError(w, http.StatusNotFound, "not_found", "")
			return
		}
		defer f.Close()
		st, err := f.Stat()
		if err != nil {
			writeWasBasError(w, http.StatusNotFound, "not_found", "")
			return
		}
		h := w.Header()
		h.Set("Content-Type", "application/octet-stream")
		h.Set("ETag", `"`+m.SHA256+`"`)
		h.Set("Cache-Control", "private, no-cache")
		http.ServeContent(w, r, m.File, st.ModTime(), f)
	}
}
