package server

import (
	"encoding/json"
	"net/http"
	"strconv"

	"aurago/internal/agent"
)

// SessionPreferences stores per-session UI preferences that can influence
// agent behavior (e.g. voice output mode).
type SessionPreferences struct {
	SpeakerMode bool `json:"speaker_mode"`
}

// GetSpeakerMode returns the operator default for channels without a browser preference.
func GetSpeakerMode() bool {
	return agent.GetVoiceMode()
}

const webSpeakerCookie = "aurago_web_speaker"

func webSpeakerMode(r *http.Request) bool {
	if c, err := r.Cookie(webSpeakerCookie); err == nil {
		return c.Value == "true"
	}
	return GetSpeakerMode()
}

func setWebSpeakerMode(w http.ResponseWriter, r *http.Request, on bool) {
	// The initial preference POST and chat completions use different URL roots.
	http.SetCookie(w, &http.Cookie{
		Name: webSpeakerCookie, Value: strconv.FormatBool(on), Path: "/",
		HttpOnly: true, Secure: IsSecureRequest(r), SameSite: http.SameSiteStrictMode,
	})
}

func registerPreferencesHandlers(mux *http.ServeMux, s *Server) {
	mux.HandleFunc("/api/preferences", handlePreferences(s))
}

func handlePreferences(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		switch r.Method {
		case http.MethodGet:
			prefs := SessionPreferences{SpeakerMode: webSpeakerMode(r)}
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(prefs)

		case http.MethodPost:
			var incoming SessionPreferences
			if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024)).Decode(&incoming); err != nil {
				http.Error(w, "invalid request body", http.StatusBadRequest)
				return
			}
			setWebSpeakerMode(w, r, incoming.SpeakerMode)
			s.Logger.Info("Browser speaker preference updated", "speaker_mode", incoming.SpeakerMode)
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]string{"status": "ok"})

		default:
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		}
	}
}
