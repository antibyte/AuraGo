package server

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"sync"
	"time"

	"aurago/internal/tools"
)

// One ID per click. A proxy can resend the same POST after a long inference,
// even after the worker has been stopped and is available for a new job.
// Never cache prompts, audio or a reply belonging to another session.
type noisemakerAttempts struct {
	mu   sync.Mutex
	seen map[[16]byte]noisemakerAttempt
}

type noisemakerAttempt struct {
	expires  time.Time // zero while in flight
	timedOut bool
	song     *noisemakerReceipt
}

// Keep a reference, never a copy of the user's prompt, lyrics or response.
// The library is authoritative, including when a track was removed.
type noisemakerReceipt struct {
	request     [sha256.Size]byte
	mediaID     int64
	filename    string
	autoLyrics  bool
	coverFailed bool
	cost        float64
}

func noisemakerRequestHash(r *http.Request, body noisemakerGenerateRequest) [sha256.Size]byte {
	h := sha256.New()
	// Match the credential precedence of authenticateDesktopPermission.
	if token, ok := bearerCredential(r.Header.Get("Authorization")); ok {
		h.Write([]byte("bearer:" + token))
	} else {
		h.Write([]byte("session:" + desktopRequestSessionHash(r)))
	}
	h.Write([]byte{0})
	// The body has already been decoded from JSON and contains only scalar fields.
	_ = json.NewEncoder(h).Encode(body)
	return [sha256.Size]byte(h.Sum(nil))
}

func (song *noisemakerReceipt) response(s *Server, dataDir string, r *http.Request, body noisemakerGenerateRequest) map[string]any {
	if song.request != noisemakerRequestHash(r, body) {
		return nil
	}
	item := &tools.MediaItem{MediaType: "music", Filename: song.filename, Description: body.Title, Prompt: body.Prompt, Lyrics: body.Lyrics}
	if song.mediaID > 0 {
		if s.MediaRegistryDB == nil {
			return nil
		}
		var err error
		item, err = tools.GetMedia(s.MediaRegistryDB, song.mediaID)
		if err != nil || item == nil || item.MediaType != "music" || item.Filename != song.filename {
			return nil
		}
	}
	webPath, ok := mediaRegistryItemDisplayWebPath(dataDir, *item)
	if !ok {
		return nil
	}
	item.WebPath = webPath
	track := noisemakerTrackJSON(*item)
	reply := map[string]any{
		"status": "ok", "title": track["title"], "filename": item.Filename, "web_path": item.WebPath,
		"duration_ms": item.DurationMs, "provider": item.Provider, "model": item.Model,
		"format": item.Format, "file_size": item.FileSize, "media_id": item.ID, "cost_estimate": song.cost,
		"daily_used": tools.MusicCounterGet(), "lyrics": item.Lyrics, "auto_lyrics": song.autoLyrics,
		"cover_url": item.SourceImage, "cover_error": "",
	}
	if song.mediaID > 0 {
		reply["track"] = track
	}
	if song.coverFailed {
		reply["cover_error"] = "cover_failed"
	}
	return reply
}

const noisemakerAttemptLimit = 1024

func (a *noisemakerAttempts) begin(id string) (finish func(noisemakerAttempt), previous *noisemakerReceipt, code string) {
	if id == "" {
		return nil, nil, "" // Older clients do not supply a request ID.
	}
	var key [16]byte
	if len(id) != hex.EncodedLen(len(key)) {
		return nil, nil, "invalid_request_id"
	}
	if _, err := hex.Decode(key[:], []byte(id)); err != nil {
		return nil, nil, "invalid_request_id"
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	now := time.Now()
	for k, item := range a.seen {
		if !item.expires.IsZero() && !now.Before(item.expires) {
			delete(a.seen, k)
		}
	}
	if item, ok := a.seen[key]; ok {
		if item.timedOut {
			return nil, nil, "acestep_timeout"
		}
		if item.song != nil {
			return nil, item.song, ""
		}
		return nil, nil, "noisemaker_duplicate"
	}
	if len(a.seen) >= noisemakerAttemptLimit {
		return nil, nil, "noisemaker_capacity"
	}
	if a.seen == nil {
		a.seen = make(map[[16]byte]noisemakerAttempt)
	}
	a.seen[key] = noisemakerAttempt{}
	return func(outcome noisemakerAttempt) {
		a.mu.Lock()
		defer a.mu.Unlock()
		outcome.expires = time.Now().Add(time.Hour)
		a.seen[key] = outcome
	}, nil, ""
}

func writeNoisemakerAttemptError(w http.ResponseWriter, code string) {
	status, message := http.StatusConflict, "This request was already submitted. Check the library before trying again."
	switch code {
	case "invalid_request_id":
		status, message = http.StatusBadRequest, "Invalid generation request ID."
	case "noisemaker_capacity":
		status, message = http.StatusTooManyRequests, "Too many recent music requests. Try again later."
	case "acestep_timeout":
		// The local compute budget was exhausted. A gateway retry cannot fix it.
		status, message = http.StatusUnprocessableEntity, "Local music generation reached its time limit. Try a shorter song."
	}
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"status": "error", "code": code, "message": message})
}
