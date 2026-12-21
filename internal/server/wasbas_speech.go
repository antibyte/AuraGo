package server

import (
	"net/http"
	"os"
	"path/filepath"

	"aurago/internal/phonon"
)

// wasbasSpeechVoice is one installed Phonon voice as GET /api/wasbas/speech lists it.
type wasbasSpeechVoice struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Language string `json:"language"`
	Gender   string `json:"gender"`
	Size     int64  `json:"size"`
	SHA256   string `json:"sha256"`
	Bundled  bool   `json:"bundled"`
}

// registerWasBasSpeech adds the routes the IDE's speech source reads (spec 4.8). Both are admin-only, as
// /api/wasbas/models is. The request never names a path: model files come from the manifest, voices from the
// catalogue through phonon.VoicePath.
func registerWasBasSpeech(mux *http.ServeMux, s *Server) {
	mux.Handle("/api/wasbas/speech", requireAdmin(s, handleWasBasSpeech(s)))
	mux.Handle("/api/wasbas/speech/file", requireAdmin(s, handleWasBasSpeechFile(s)))
}

// wasbasSpeechGet admits a GET with desktop read permission and answers every other request.
func wasbasSpeechGet(s *Server, w http.ResponseWriter, r *http.Request) bool {
	if r.Method != http.MethodGet {
		w.Header().Set("Allow", http.MethodGet)
		writeWasBasError(w, http.StatusMethodNotAllowed, "method_not_allowed", "")
		return false
	}
	return requireDesktopOperation(s, w, r, desktopScopeRead, desktopRead)
}

func wasbasSpeechDataDir(s *Server) string {
	if cfg := s.ConfigSnapshot(); cfg != nil {
		return cfg.Directories.DataDir
	}
	return ""
}

// handleWasBasSpeech serves GET /api/wasbas/speech: state "ready" when the three model files of the speech module
// are verified (else "missing"), their pins, and the installed voices in catalogue order.
func handleWasBasSpeech(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !wasbasSpeechGet(s, w, r) {
			return
		}
		root := phonon.Root()
		state := "ready"
		if phonon.ModelReady(root) != nil {
			state = "missing"
		}
		voices := []wasbasSpeechVoice{}
		for _, v := range phonon.Voices(root, wasbasSpeechDataDir(s)) {
			if v.Installed {
				voices = append(voices, wasbasSpeechVoice{ID: v.ID, Name: v.Name, Language: v.Language, Gender: v.Gender, Size: v.Size, SHA256: v.SHA256, Bundled: v.Bundled})
			}
		}
		writeWasBasJSON(w, http.StatusOK, map[string]any{"state": state, "files": phonon.ModelFiles(), "voices": voices})
	}
}

// handleWasBasSpeechFile serves GET /api/wasbas/speech/file?name=<model file> or ?voice=<catalogue id>. Exactly one
// of the two must be given. Anything else, an unknown name and a missing file give 404.
func handleWasBasSpeechFile(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !wasbasSpeechGet(s, w, r) {
			return
		}
		q := r.URL.Query()
		root := phonon.Root()
		path, sha := "", ""
		if q.Has("name") && !q.Has("voice") {
			if p, file, err := phonon.ModelPath(root, q.Get("name")); err == nil {
				path, sha = p, file.SHA256
			}
		} else if q.Has("voice") && !q.Has("name") {
			if v, ok := phonon.Lookup(q.Get("voice")); ok {
				if p, err := phonon.VoicePath(root, wasbasSpeechDataDir(s), v.ID); err == nil {
					path, sha = p, v.SHA256
				}
			}
		}
		if path == "" {
			writeWasBasError(w, http.StatusNotFound, "not_found", "")
			return
		}
		f, err := os.Open(path)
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
		h.Set("ETag", `"`+sha+`"`)
		h.Set("Cache-Control", "private, no-cache")
		http.ServeContent(w, r, filepath.Base(path), st.ModTime(), f)
	}
}
