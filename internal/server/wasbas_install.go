package server

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"image"
	"image/png"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"aurago/internal/desktop"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/service"
	"aurago/internal/wbapp"
)

// Decoding a signed installation temporarily holds both the encoded and decoded assets.
var wasbasPackageReaders = make(chan struct{}, 2)

const wasbasIconSize = 64

type wasbasInstallRequest struct {
	Name   string            `json:"name"`
	Files  []service.File    `json:"files"`
	Assets map[string][]byte `json:"assets"`
	// Omitted keeps an existing icon. An empty string explicitly restores automatic artwork.
	IconRGBA []byte `json:"icon_rgba"`
	Approval string `json:"approval,omitempty"`
}

// Only the compiled client and selected assets cross the player boundary.
type wasbasClient struct {
	Wasm    string            `json:"wasm_b64"`
	Imports []string          `json:"imports"`
	Assets  map[string][]byte `json:"assets"`
}
type wasbasPackage struct {
	Client  wasbasClient     `json:"client"`
	Backend wbapp.Definition `json:"backend"`
	IconPNG string           `json:"icon_png,omitempty"`
}

func (req *wasbasInstallRequest) valid() bool {
	req.Name = strings.TrimSpace(req.Name)
	if req.Name == "" || utf8.RuneCountInString(req.Name) > 64 || strings.ContainsAny(req.Name, "/\\") ||
		strings.IndexFunc(req.Name, func(r rune) bool { return unicode.IsControl(r) || unicode.Is(unicode.Bidi_Control, r) }) >= 0 ||
		len(req.Assets) > 512 || len(req.Approval) > 64 ||
		(len(req.IconRGBA) != 0 && len(req.IconRGBA) != wasbasIconSize*wasbasIconSize*4) {
		return false
	}
	if len(req.IconRGBA) > 0 {
		visible := false
		for i := 3; i < len(req.IconRGBA); i += 4 {
			if req.IconRGBA[i] != 0 {
				visible = true
				break
			}
		}
		if !visible {
			return false
		}
	}
	size := 0
	for _, file := range req.Files {
		size += len(file.Path) + len(file.Text)
		if size > wasbasProjectBodyLimit {
			return false
		}
	}
	if req.Assets == nil {
		req.Assets = map[string][]byte{}
	}
	total := 0
	for path, data := range req.Assets {
		total += len(data)
		if len(path) > 512 || !validWasBasAssetPath("WasBas/installed/"+path) || data == nil || len(data) > wasbasMaxAssetBytes || total > 64<<20 {
			return false
		}
	}
	return true
}

func handleWasBasInstall(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !wasbasHostAllowed(s, w, r) || !requireDesktopOperation(s, w, r, desktopScopeAdmin, desktopWrite) {
			return
		}
		svc, hub, err := s.getDesktopService(r.Context())
		if err != nil || !svc.Config().AllowGeneratedApps || svc.Config().ReadOnly {
			writeWasBasError(w, 403, "install_disabled", "")
			return
		}
		select {
		case wbExportSlot <- struct{}{}:
			defer func() { <-wbExportSlot }()
		default:
			writeWasBasError(w, 429, "busy", "")
			return
		}
		var req wasbasInstallRequest
		if !decodeWasBasJSON(w, r, &req, desktop.WasBasMaxPackage) || !wasbasFileCountOK(w, req.Files) {
			return
		}
		if !req.valid() {
			writeWasBasError(w, 400, "invalid_input", "")
			return
		}
		ctx := r.Context()
		target, err := svc.WasBasTarget(ctx, req.Name)
		if err != nil {
			writeWasBasError(w, 409, "conflict", "")
			return
		}

		// Match the IDE's split between the client project and server modules.
		var files []service.File
		for _, f := range req.Files {
			if !strings.HasPrefix(f.Path, "server/") {
				files = append(files, f)
			}
		}
		project, err := service.Project(files, "")
		if err != nil {
			writeWasBasRequestError(w, err)
			return
		}
		build := service.Build(ctx, project, ir.ProfileIDERun)
		if !build.OK {
			writeWasBasJSON(w, 200, map[string]any{"diagnostics": build.Diagnostics})
			return
		}
		backend, err := wbapp.Compile(ctx, req.Files)
		if err != nil {
			writeWasBasError(w, 400, "invalid_backend", "")
			return
		}

		review := wasbasReviewImports(build.Imports)
		for _, action := range backend.Actions {
			review = append(review, action.Grants...)
		}
		slices.Sort(review)
		review = slices.Compact(review)
		if len(review) > 0 || target.ID != "" || req.Approval != "" {
			// Bind an explicit confirmation to the submitted source and assets
			// and to the exact previous installation. Never replay a stale update.
			approval := req.Approval
			req.Approval = ""
			input, err := json.Marshal(req)
			if err != nil {
				writeWasBasError(w, 400, "invalid_input", "")
				return
			}
			digest := wbapp.Digest(append(input, target.ID+target.Revision...))
			if approval != digest {
				writeWasBasJSON(w, 200, map[string]any{"approval": digest, "review": review, "update": target.ID != ""})
				return
			}
		}
		if req.IconRGBA != nil {
			// Only fixed-size pixels cross the boundary. Never serve an uploaded file or URL.
			target.IconPNG = ""
			if len(req.IconRGBA) != 0 {
				img := &image.NRGBA{Pix: req.IconRGBA, Stride: 4 * wasbasIconSize, Rect: image.Rect(0, 0, wasbasIconSize, wasbasIconSize)}
				var buf bytes.Buffer
				if err := png.Encode(&buf, img); err != nil {
					writeWasBasError(w, 500, "install_failed", "")
					return
				}
				target.IconPNG = base64.StdEncoding.EncodeToString(buf.Bytes())
			}
		}
		pkg, err := json.Marshal(wasbasPackage{
			Client:  wasbasClient{Wasm: build.WasmB64, Imports: build.Imports, Assets: req.Assets},
			Backend: backend, IconPNG: target.IconPNG,
		})
		maxMB := svc.Config().MaxFileSizeMB
		if maxMB <= 0 {
			maxMB = 50
		}
		if err != nil || len(pkg) > desktop.WasBasMaxPackage || int64(len(pkg)) > int64(maxMB)<<20 {
			writeWasBasError(w, 413, "too_large", "")
			return
		}
		id, err := svc.InstallWasBasApp(ctx, req.Name, target, pkg)
		if errors.Is(err, desktop.ErrWasBasConflict) {
			writeWasBasError(w, 409, "conflict", "")
			return
		}
		if err != nil {
			writeWasBasError(w, 500, "install_failed", "")
			return
		}
		// Respect a removed desktop shortcut when publishing a new version.
		shortcut := target.Revision == "" && svc.AddDesktopAppShortcut(ctx, id, desktop.SourceUser) == nil
		broadcastDesktopEvent(s, hub, desktop.Event{Type: "desktop_changed", Payload: map[string]any{"operation": "install_app", "app_id": id}, CreatedAt: time.Now().UTC()})
		writeWasBasJSON(w, 200, map[string]any{"id": id, "shortcut": shortcut, "updated": target.Revision != ""})
	}
}

func readWasBasPackage(s *Server, r *http.Request, id string) (wasbasPackage, string, error) {
	var pkg wasbasPackage
	select {
	case wasbasPackageReaders <- struct{}{}:
		defer func() { <-wasbasPackageReaders }()
	case <-r.Context().Done():
		return pkg, "", r.Context().Err()
	}
	svc, _, err := s.getDesktopService(r.Context())
	if err != nil {
		return pkg, "", err
	}
	data, err := svc.ReadWasBasApp(r.Context(), id)
	if err != nil {
		return pkg, "", err
	}
	if err := json.Unmarshal(data, &pkg); err != nil {
		return pkg, "", err
	}
	return pkg, wbapp.Digest(data), nil
}

func handleWasBasLaunch(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !wasbasHostAllowed(s, w, r) || !checkDesktopOperation(s, w, r, desktopExecute) {
			return
		}
		var req struct {
			ID string `json:"id"`
		}
		if !decodeWasBasJSON(w, r, &req, 512) {
			return
		}
		pkg, revision, err := readWasBasPackage(s, r, req.ID)
		if err != nil {
			writeWasBasError(w, 403, "invalid_package", "")
			return
		}
		writeWasBasJSON(w, 200, map[string]any{"client": pkg.Client, "revision": revision, "root": desktop.WasBasDataDir + "/" + req.ID})
	}
}
