package server

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"time"

	"aurago/internal/desktop"
)

// Decompress only one package at a time, independent of browser windows.
var appearanceInstallSlot = make(chan struct{}, 1)

func handleDesktopAppearance(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "private, no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		if !requireDesktopPermission(s, w, r, desktopScopeAdmin) {
			return
		}
		if desktopMethodOperation(r.Method) == desktopWrite {
			_, bearer := bearerCredential(r.Header.Get("Authorization"))
			if (!bearer && r.Header.Get("Origin") == "") || !sameOriginOrNoOrigin(r) {
				jsonError(w, "Same-origin request required", http.StatusForbidden)
				return
			}
		}
		ctx := r.Context()
		svc, hub, err := s.getDesktopService(ctx)
		if err != nil {
			jsonError(w, "Desktop unavailable", http.StatusServiceUnavailable)
			return
		}
		q := r.URL.Query()
		id, item, app := q.Get("pack"), q.Get("item"), q.Get("app_id")
		var pack desktop.AppearancePack
		switch r.Method {
		case http.MethodGet, http.MethodHead:
			if id == "" && item == "" {
				writeJSON(w, map[string]any{"catalog": desktop.AppearanceCatalog()})
				return
			}
			data, mediaType, err := svc.AppearanceAsset(ctx, id, item)
			if err != nil {
				writeAppearanceError(w, err)
				return
			}
			w.Header().Set("Content-Type", mediaType)
			w.Header().Set("Content-Length", strconv.Itoa(len(data)))
			w.Header().Set("Content-Security-Policy", "sandbox; default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'")
			w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
			if r.Method != http.MethodHead {
				_, _ = w.Write(data)
			}
			return
		case http.MethodPost:
			select {
			case appearanceInstallSlot <- struct{}{}:
				defer func() { <-appearanceInstallSlot }()
			default:
				w.Header().Set("Retry-After", "3")
				jsonError(w, "Desktop installation in progress", http.StatusTooManyRequests)
				return
			}
			kind, catalog := q.Get("kind"), q.Get("catalog")
			limit := int64(desktop.IconPackLimit)
			switch {
			case catalog != "":
				if app != "" || kind != "" {
					writeAppearanceError(w, desktop.ErrAppearanceInvalid)
					return
				}
				limit = 0
			case app != "":
				limit = desktop.AppIconLimit
			case kind == "font":
				limit = desktop.FontLimit
			case kind != "icons":
				writeAppearanceError(w, desktop.ErrAppearanceInvalid)
				return
			}
			data, readErr := io.ReadAll(http.MaxBytesReader(w, r.Body, limit))
			if readErr != nil {
				writeAppearanceError(w, desktop.ErrAppearanceLimit)
				return
			}
			if app != "" {
				err = svc.SetAppIcon(ctx, app, "", data)
			} else {
				pack, err = svc.InstallAppearance(ctx, kind, q.Get("name"), catalog, data)
			}
		case http.MethodPut:
			var body struct {
				Icon *string `json:"icon"`
			}
			if decodeDesktopJSON(w, r, &body, desktopSmallJSONBodyLimit) != nil || body.Icon == nil {
				writeAppearanceError(w, desktop.ErrAppearanceInvalid)
				return
			}
			err = svc.SetAppIcon(ctx, app, *body.Icon, nil)
		case http.MethodDelete:
			err = svc.RemoveAppearance(ctx, id)
		default:
			w.Header().Set("Allow", "GET, HEAD, POST, PUT, DELETE")
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if err != nil {
			writeAppearanceError(w, err)
			return
		}
		broadcastDesktopEvent(s, hub, desktop.Event{Type: "desktop_changed", Payload: map[string]any{"operation": "appearance"}, CreatedAt: time.Now().UTC()})
		writeJSON(w, map[string]any{"status": "ok", "id": pack.ID})
	}
}

func writeAppearanceError(w http.ResponseWriter, err error) {
	status, code := http.StatusInternalServerError, "appearance_storage"
	switch {
	case errors.Is(err, desktop.ErrAppearanceMissing):
		status, code = http.StatusNotFound, "appearance_missing"
	case errors.Is(err, desktop.ErrAppearanceInvalid):
		status, code = http.StatusBadRequest, "appearance_invalid"
	case errors.Is(err, desktop.ErrAppearanceLimit):
		status, code = http.StatusRequestEntityTooLarge, "appearance_limit"
	case errors.Is(err, desktop.ErrAppearanceDownload):
		status, code = http.StatusBadGateway, "appearance_download"
	case errors.Is(err, desktop.ErrAppearanceIntegrity):
		status, code = http.StatusBadGateway, "appearance_integrity"
	case errors.Is(err, desktop.ErrWorkspaceReadOnly):
		status, code = http.StatusForbidden, "desktop_readonly"
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"code": code})
}
