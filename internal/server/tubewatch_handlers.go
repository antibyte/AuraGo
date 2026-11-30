package server

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"strconv"
	"strings"

	"aurago/internal/tubewatch"
)

const (
	tubeWatchJSONLimit = 64 << 10
	tubeWatchCSVLimit  = 1 << 20
)

func registerTubeWatchRoutes(mux *http.ServeMux, s *Server) {
	mux.HandleFunc("/api/desktop/tubewatch/", s.handleTubeWatch)
}

var tubeWatchErrors = []struct {
	err           error
	status        int
	code, message string
}{
	{tubewatch.ErrInvalidInput, http.StatusBadRequest, "invalid_input", "The request is not valid."},
	{tubewatch.ErrNotFound, http.StatusNotFound, "not_found", "Not found."},
	{tubewatch.ErrDuplicate, http.StatusConflict, "duplicate", "The channel is already in the list."},
	{tubewatch.ErrConsentRequired, http.StatusUnprocessableEntity, "consent_required", "YouTube answered with a consent page."},
	{tubewatch.ErrResolveFailed, http.StatusUnprocessableEntity, "resolve_failed", "The channel could not be resolved."},
	{tubewatch.ErrReadOnly, http.StatusForbidden, "read_only", "The desktop is read-only."},
	{tubewatch.ErrDisabled, http.StatusForbidden, "disabled", "TubeWatch is disabled."},
	{tubewatch.ErrRateLimited, http.StatusTooManyRequests, "rate_limited", "Too many requests right now. Try again in a few minutes."},
	{tubewatch.ErrTooLarge, http.StatusRequestEntityTooLarge, "too_large", "The request or response is too large."},
	{tubewatch.ErrNotListed, http.StatusNotFound, "not_listed", "The video is not in the list."},
	{tubewatch.ErrNoTranscript, http.StatusServiceUnavailable, "unavailable", "No transcript is available."},
	{tubewatch.ErrNotYetAvailable, http.StatusServiceUnavailable, "unavailable", "Not available yet."},
}

func tubeWatchJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func tubeWatchFail(w http.ResponseWriter, status int, code, message string) {
	tubeWatchJSON(w, status, map[string]map[string]string{"error": {"code": code, "message": message}})
}

func (s *Server) tubeWatchError(w http.ResponseWriter, err error) {
	for _, e := range tubeWatchErrors {
		if errors.Is(err, e.err) {
			if e.status >= http.StatusInternalServerError || e.err == tubewatch.ErrResolveFailed || e.err == tubewatch.ErrConsentRequired || e.err == tubewatch.ErrRateLimited {
				if s != nil && s.Logger != nil {
					s.Logger.Warn("[TubeWatch] Request failed", "code", e.code, "error", err)
				}
			}
			tubeWatchFail(w, e.status, e.code, e.message)
			return
		}
	}
	if s != nil && s.Logger != nil {
		s.Logger.Warn("[TubeWatch] Request failed", "error", err)
	}
	tubeWatchFail(w, http.StatusInternalServerError, "internal", "Internal error.")
}

func (s *Server) tubeWatchReply(w http.ResponseWriter, status int, v any, err error) {
	if err != nil {
		s.tubeWatchError(w, err)
		return
	}
	if v == nil {
		w.WriteHeader(status)
		return
	}
	tubeWatchJSON(w, status, v)
}

func (s *Server) tubeWatchImage(w http.ResponseWriter, data []byte, contentType string, err error) {
	if err != nil {
		s.tubeWatchError(w, err)
		return
	}
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Cache-Control", "private, max-age=86400")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Length", strconv.Itoa(len(data)))
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}

func tubeWatchBodyErr(err error) error {
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		return tubewatch.ErrTooLarge
	}
	return tubewatch.ErrInvalidInput
}

func tubeWatchDecode(w http.ResponseWriter, r *http.Request, dst any) error {
	return tubeWatchDecodeBody(w, r, dst, false)
}

// tubeWatchDecodeBody decodes a JSON body; when required is set an empty body
// is rejected instead of leaving dst at its zero value.
func tubeWatchDecodeBody(w http.ResponseWriter, r *http.Request, dst any, required bool) error {
	r.Body = http.MaxBytesReader(w, r.Body, tubeWatchJSONLimit)
	d := json.NewDecoder(r.Body)
	d.DisallowUnknownFields()
	if err := d.Decode(dst); err != nil {
		if errors.Is(err, io.EOF) {
			if required {
				return tubewatch.ErrInvalidInput
			}
			return nil
		}
		return tubeWatchBodyErr(err)
	}
	if err := d.Decode(new(any)); err != io.EOF {
		if err == nil {
			return tubewatch.ErrInvalidInput
		}
		return tubeWatchBodyErr(err)
	}
	return nil
}

func tubeWatchImportBody(w http.ResponseWriter, r *http.Request) (io.Reader, error) {
	r.Body = http.MaxBytesReader(w, r.Body, tubeWatchCSVLimit+(64<<10))
	mediaType, params, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil {
		mediaType = ""
	}
	var src io.Reader = r.Body
	switch mediaType {
	case "multipart/form-data":
		mr := multipart.NewReader(r.Body, params["boundary"])
		for {
			part, err := mr.NextPart()
			if err != nil {
				return nil, tubeWatchBodyErr(err)
			}
			if part.FormName() == "file" {
				src = part
				break
			}
			_ = part.Close()
		}
	case "", "text/csv", "text/plain", "application/csv", "application/vnd.ms-excel", "application/octet-stream":
	default:
		return nil, tubewatch.ErrInvalidInput
	}
	data, err := io.ReadAll(io.LimitReader(src, tubeWatchCSVLimit+1))
	if err != nil {
		return nil, tubeWatchBodyErr(err)
	}
	if len(data) > tubeWatchCSVLimit {
		return nil, tubewatch.ErrTooLarge
	}
	return bytes.NewReader(data), nil
}

func (s *Server) handleTubeWatch(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if !requireDesktopPermission(s, w, r, desktopMethodScope(r.Method)) {
		return
	}
	if !newspaperOriginOK(r) {
		tubeWatchFail(w, http.StatusForbidden, "forbidden", "Same-origin request required.")
		return
	}
	svc := s.TubeWatch
	if svc == nil {
		tubeWatchFail(w, http.StatusServiceUnavailable, "unavailable", "TubeWatch is unavailable.")
		return
	}
	ctx, path := r.Context(), strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/desktop/tubewatch/"), "/")
	parts := strings.Split(path, "/")
	decodeWith := func(dst any, required bool) bool {
		if err := tubeWatchDecodeBody(w, r, dst, required); err != nil {
			s.tubeWatchError(w, err)
			return false
		}
		return true
	}
	decode := func(dst any) bool { return decodeWith(dst, false) }
	get, post := r.Method == http.MethodGet, r.Method == http.MethodPost
	switch {
	case get && path == "state":
		st, err := svc.State(ctx)
		s.tubeWatchReply(w, http.StatusOK, st, err)
	case get && path == "videos":
		q := r.URL.Query()
		query := tubewatch.VideoQuery{Filter: q.Get("filter"), ChannelID: q.Get("channel"), Before: q.Get("before")}
		if raw := q.Get("limit"); raw != "" {
			n, err := strconv.Atoi(raw)
			if err != nil {
				s.tubeWatchError(w, tubewatch.ErrInvalidInput)
				return
			}
			query.Limit = n
		}
		page, err := svc.Videos(ctx, query)
		s.tubeWatchReply(w, http.StatusOK, page, err)
	case post && path == "channels/resolve":
		var in struct {
			Input string `json:"input"`
		}
		if decode(&in) {
			p, err := svc.Resolve(ctx, in.Input)
			s.tubeWatchReply(w, http.StatusOK, p, err)
		}
	case post && path == "channels":
		var in tubewatch.AddChannelRequest
		if decode(&in) {
			ch, err := svc.AddChannel(ctx, in)
			s.tubeWatchReply(w, http.StatusCreated, ch, err)
		}
	case post && path == "channels/import":
		body, err := tubeWatchImportBody(w, r)
		if err != nil {
			s.tubeWatchError(w, err)
			return
		}
		res, err := svc.ImportTakeout(ctx, body)
		s.tubeWatchReply(w, http.StatusOK, res, err)
	case r.Method == http.MethodPatch && len(parts) == 2 && parts[0] == "channels":
		var in tubewatch.ChannelPatch
		if decode(&in) {
			ch, err := svc.UpdateChannel(ctx, parts[1], in)
			s.tubeWatchReply(w, http.StatusOK, ch, err)
		}
	case r.Method == http.MethodDelete && len(parts) == 2 && parts[0] == "channels":
		s.tubeWatchReply(w, http.StatusNoContent, nil, svc.RemoveChannel(ctx, parts[1]))
	case post && path == "videos/seen-all":
		var in struct {
			ChannelID string `json:"channel_id"`
		}
		if decode(&in) {
			n, err := svc.MarkAllSeen(ctx, in.ChannelID)
			s.tubeWatchReply(w, http.StatusOK, map[string]int{"count": n}, err)
		}
	case post && len(parts) == 3 && parts[0] == "videos" && parts[2] == "seen":
		s.tubeWatchReply(w, http.StatusNoContent, nil, svc.MarkSeen(ctx, parts[1]))
	case post && len(parts) == 3 && parts[0] == "videos" && parts[2] == "summarize":
		job, err := svc.RequestSummary(ctx, parts[1])
		s.tubeWatchReply(w, http.StatusAccepted, job, err)
	case post && path == "check-now":
		n, err := svc.CheckNow(ctx)
		s.tubeWatchReply(w, http.StatusOK, map[string]int{"channels": n}, err)
	case get && path == "settings":
		st, err := svc.Settings(ctx)
		s.tubeWatchReply(w, http.StatusOK, st, err)
	case r.Method == http.MethodPut && path == "settings":
		var in tubewatch.Settings
		if decodeWith(&in, true) {
			st, err := svc.UpdateSettings(ctx, in)
			s.tubeWatchReply(w, http.StatusOK, st, err)
		}
	case get && len(parts) == 2 && parts[0] == "thumb":
		data, ct, err := svc.Thumbnail(ctx, parts[1])
		s.tubeWatchImage(w, data, ct, err)
	case get && len(parts) == 2 && parts[0] == "avatar":
		data, ct, err := svc.Avatar(ctx, parts[1])
		s.tubeWatchImage(w, data, ct, err)
	default:
		tubeWatchFail(w, http.StatusNotFound, "not_found", "Not found.")
	}
}
