package server

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"strings"

	"aurago/internal/config"
	"aurago/internal/localasr"
	"aurago/internal/mediabins"
	"gopkg.in/yaml.v3"
)

func registerLocalASRRoutes(mux *http.ServeMux, s *Server) {
	for _, op := range []string{"status", "install", "test", "repair", "disable", "remove", "cancel"} {
		mux.Handle("/api/local-asr/"+op, requireAdmin(s, handleLocalASR(s, op)))
	}
	// Chat users need only the capture policy, never hardware or admin details.
	mux.HandleFunc("/api/voice/input", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		cfg := s.ConfigSnapshot()
		if cfg == nil {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		mode := "browser"
		if config.IsNano(cfg.Whisper.Mode) {
			mode = config.NanoMode
		}
		if cfg.SpeechLab.Active() && cfg.SpeechLab.ChatInputEnabled {
			mode = "speech_lab"
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]string{"mode": mode})
	})
}

func handleLocalASR(s *Server, op string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if op == "status" && r.Method != http.MethodGet || op != "status" && r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		cfg := s.ConfigSnapshot()
		if cfg == nil || s.LocalASR == nil {
			jsonError(w, "local_asr_unavailable", 503)
			return
		}
		old, mode := cfg.LocalASR, cfg.Whisper.Mode
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Type", "application/json")
		if op == "status" {
			show := old
			if q := r.URL.Query(); q.Has("backend") {
				show.Backend = q.Get("backend")
				show.CPUFallback = q.Get("cpu_fallback") == "true"
				if show.Validate() != nil {
					jsonError(w, "invalid_local_asr_settings", 400)
					return
				}
			}
			_, fferr := mediabins.Resolve(cfg.Tools.MediaConversion.FFmpegPath, []string{"ffmpeg"})
			json.NewEncoder(w).Encode(map[string]any{
				"settings": old, "mode": mode, "selected": config.IsNano(mode), "speech_lab": cfg.SpeechLab.Active() && cfg.SpeechLab.ChatInputEnabled,
				"status": s.LocalASR.Status(show), "ffmpeg": fferr == nil,
			})
			return
		}
		if _, bearer := bearerCredential(r.Header.Get("Authorization")); !bearer && !checkCSRFOrigin(r) {
			jsonError(w, "csrf_check_failed", 403)
			return
		}
		if op == "cancel" {
			s.LocalASR.Cancel()
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next := old
		if op == "install" || op == "repair" {
			decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096))
			decoder.DisallowUnknownFields()
			var request struct {
				Settings *config.LocalASRConfig `json:"settings"`
				Confirm  bool                   `json:"confirm"`
			}
			if decoder.Decode(&request) != nil || decoder.Decode(&struct{}{}) != io.EOF || !request.Confirm || request.Settings == nil {
				jsonError(w, "invalid_local_asr_request", 400)
				return
			}
			next = *request.Settings
			next.Enabled = true
		} else if op == "test" {
			if !old.Enabled {
				jsonError(w, "local_asr_disabled", 409)
				return
			}
		} else {
			next.Enabled = false
		}
		if next.Validate() != nil {
			jsonError(w, "invalid_local_asr_settings", 400)
			return
		}
		err := s.LocalASR.Begin(op, next, func() error {
			return s.persistLocalASR(cfg.ConfigPath, old, mode, next)
		})
		if err != nil {
			jsonError(w, err.Error(), http.StatusConflict)
			return
		}
		w.WriteHeader(http.StatusAccepted)
		json.NewEncoder(w).Encode(map[string]string{"operation": op})
	}
}

func (s *Server) persistLocalASR(path string, old config.LocalASRConfig, mode string, next config.LocalASRConfig) error {
	s.CfgSaveMu.Lock()
	defer s.CfgSaveMu.Unlock()
	live := s.ConfigSnapshot()
	if live == nil || live.ConfigPath != path || live.LocalASR != old || live.Whisper.Mode != mode || strings.TrimSpace(path) == "" {
		return localasr.ErrStale
	}
	if s.SIPPhone != nil {
		release, err := s.SIPPhone.ReserveSpeechLabStackChange()
		if err != nil {
			return localasr.ErrBusy
		}
		defer release()
	}
	before, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	after, err := localASRYAML(before, next)
	if err != nil {
		return err
	}
	reloaded, err := saveProviderConfig(s, path, before, after, nil)
	if err != nil {
		return err
	}
	reloaded.Runtime = live.Runtime
	s.CfgMu.Lock()
	s.replaceConfigSnapshot(reloaded)
	s.CfgMu.Unlock()
	if s.ConfigSnapshot() != reloaded {
		if err := config.WriteFileAtomic(path, before, 0600); err != nil {
			return err
		}
		return localasr.ErrStale
	}
	return nil
}

// Preserve the configured remote provider and unrelated YAML. Disabling Nano
// must never silently turn microphone uploads into cloud requests.
func localASRYAML(before []byte, next config.LocalASRConfig) ([]byte, error) {
	var doc yaml.Node
	if err := yaml.Unmarshal(before, &doc); err != nil {
		return nil, err
	}
	if len(doc.Content) != 1 || doc.Content[0].Kind != yaml.MappingNode {
		return nil, errors.New("invalid config")
	}
	section := func(n *yaml.Node, k string) *yaml.Node {
		for i := 0; i+1 < len(n.Content); i += 2 {
			if n.Content[i].Value == k {
				return n.Content[i+1]
			}
		}
		v := &yaml.Node{Kind: yaml.MappingNode, Tag: "!!map"}
		appendYAMLNodeField(n, k, v)
		return v
	}
	root := doc.Content[0]
	if err := section(root, "local_asr").Encode(next); err != nil {
		return nil, err
	}
	if next.Enabled {
		whisper := section(root, "whisper")
		if whisper.Kind != yaml.MappingNode {
			return nil, errors.New("invalid whisper config")
		}
		if err := section(whisper, "mode").Encode(config.NanoMode); err != nil {
			return nil, err
		}
	}
	return yaml.Marshal(&doc)
}
