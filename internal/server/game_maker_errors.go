package server

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"

	"aurago/internal/gamemaker"
)

func gameMakerError(w http.ResponseWriter, status int, code, message string) {
	writeGameMakerJSON(w, status, map[string]string{"code": code, "error": message})
}

// The public message is a fallback for API clients. Never reflect underlying
// storage errors, model output or request data into either transport.
func handleGameMakerError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, gamemaker.ErrNotFound):
		gameMakerError(w, 404, "not_found", "Game Maker record not found")
	case errors.Is(err, gamemaker.ErrDisabled):
		gameMakerError(w, 403, "disabled", "Game Maker is disabled")
	case errors.Is(err, gamemaker.ErrReadOnly):
		gameMakerError(w, 403, "readonly", "This operation is not allowed")
	case errors.Is(err, gamemaker.ErrInvalidToken):
		gameMakerError(w, 403, "invalid_token", "Invalid or expired game token")
	case errors.Is(err, gamemaker.ErrBusy):
		gameMakerError(w, 409, "busy", "Another game job is running")
	case errors.Is(err, gamemaker.ErrProjectLimit):
		gameMakerError(w, 409, "project_limit", "Game project limit reached")
	case errors.Is(err, gamemaker.ErrNoRevision):
		gameMakerError(w, 409, "no_revision", "Project has no playable revision")
	case errors.Is(err, gamemaker.ErrPlayStateConflict):
		gameMakerError(w, 409, "conflict", "A newer save or revision exists")
	case errors.Is(err, gamemaker.ErrSkillsUnusable):
		gameMakerError(w, 412, "skills", "Game Maker skills could not be verified")
	case errors.Is(err, gamemaker.ErrInvalidPath):
		gameMakerError(w, 400, "invalid_path", "Invalid game path")
	case errors.Is(err, gamemaker.ErrInvalidRequest):
		gameMakerError(w, 400, "invalid_request", "Invalid game request")
	case errors.Is(err, gamemaker.ErrStreamLimit):
		w.Header().Set("Retry-After", "15")
		gameMakerError(w, 429, "stream_limit", "Too many open game streams")
	case errors.Is(err, gamemaker.ErrRevisionIntegrity):
		gameMakerError(w, 500, "integrity", "Revision integrity check failed")
	case errors.Is(err, context.DeadlineExceeded), errors.Is(err, context.Canceled):
		gameMakerError(w, 408, "timeout", "Game request interrupted")
	default:
		slog.Error("Game Maker request failed", "error", err)
		gameMakerError(w, 500, "internal", "Game Maker request failed")
	}
}

func decodeGameMakerJSONLimit(w http.ResponseWriter, r *http.Request, destination any, limit int64) error {
	r.Body = http.MaxBytesReader(w, r.Body, limit)
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	err := decoder.Decode(&destination)
	if err == nil && destination == nil {
		err = errors.New("null game maker request")
	}
	if err == nil {
		err = decoder.Decode(new(json.RawMessage))
		if err == io.EOF {
			return nil
		}
		if err == nil {
			err = errors.New("multiple game maker requests")
		}
	}
	var large *http.MaxBytesError
	if errors.As(err, &large) {
		gameMakerError(w, 413, "too_large", "Game Maker request too large")
	} else {
		gameMakerError(w, 400, "invalid_json", "Expected one valid JSON object")
	}
	return err
}
