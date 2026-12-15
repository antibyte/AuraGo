package server

import (
	"encoding/hex"
	"encoding/json"
	"net/http"
	"sync"
	"time"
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
}

const noisemakerAttemptLimit = 1024

func (a *noisemakerAttempts) begin(id string) (finish func(bool), code string) {
	if id == "" {
		return nil, "" // Older clients do not supply a request ID.
	}
	var key [16]byte
	if len(id) != hex.EncodedLen(len(key)) {
		return nil, "invalid_request_id"
	}
	if _, err := hex.Decode(key[:], []byte(id)); err != nil {
		return nil, "invalid_request_id"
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
			return nil, "acestep_timeout"
		}
		return nil, "noisemaker_duplicate"
	}
	if len(a.seen) >= noisemakerAttemptLimit {
		return nil, "noisemaker_capacity"
	}
	if a.seen == nil {
		a.seen = make(map[[16]byte]noisemakerAttempt)
	}
	a.seen[key] = noisemakerAttempt{}
	return func(timedOut bool) {
		a.mu.Lock()
		defer a.mu.Unlock()
		a.seen[key] = noisemakerAttempt{expires: time.Now().Add(time.Hour), timedOut: timedOut}
	}, ""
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
