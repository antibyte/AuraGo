package server

import (
	"bytes"
	"context"
	"fmt"
	"math"
	"mime"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"aurago/internal/desktop"
	"aurago/internal/fileutil"
	"aurago/internal/forma"
	"aurago/internal/security"
	"aurago/internal/tools"
)

const formaSmokeSource = "part = box(1, 1, 1)"

func (a formaAccess) buildAndSave(ctx context.Context, id string, revision int, name, source string) (forma.Revision, forma.Inspection, error) {
	if id != "" && revision < 1 || id == "" && revision != 0 || security.Scrub(source) != source {
		return forma.Revision{}, forma.Inspection{}, errFormaRequest
	}
	build, err := a.engine.Build(ctx, source)
	if err != nil {
		return forma.Revision{}, build.Inspection, err
	}
	model, err := a.save(ctx, forma.SaveRequest{ID: id, ExpectedRevision: revision, Name: name, Source: source, Build: build})
	return model, build.Inspection, err
}

func formaFormat(raw string) (format, contentType string) {
	switch format = strings.ToLower(strings.TrimSpace(raw)); format {
	case "forma":
		return format, "text/plain; charset=utf-8"
	case "png":
		return format, "image/png"
	case "glb":
		return format, "model/gltf-binary"
	case "stl":
		return format, "model/stl"
	case "3mf":
		return format, "model/3mf"
	default:
		return "", ""
	}
}

func formaFilename(id string, revision int, format string) string {
	return fmt.Sprintf("forma-%s-r%d.%s", id, revision, format)
}

func (a formaAccess) artifact(ctx context.Context, id string, revision int, format string) ([]byte, forma.Revision, error) {
	if format == "png" && revision > 0 {
		data, err := a.library.Thumbnail(ctx, formaOwnerScope, id, revision)
		if err == nil {
			err = a.check(ctx)
		}
		return data, forma.Revision{ID: id, Revision: revision}, err
	}
	model, err := a.library.Get(ctx, formaOwnerScope, id, revision)
	if err != nil {
		return nil, model, err
	}
	var data []byte
	switch format {
	case "forma":
		data = []byte(model.Source)
	case "png":
		data = model.PNG
	case "glb":
		data = model.GLB
	case "stl", "3mf":
		data, err = a.engine.Export(ctx, model.Source, format)
	default:
		return nil, model, forma.ErrInvalidFormat
	}
	if err == nil {
		err = a.check(ctx)
	}
	if err != nil {
		return nil, model, err
	}
	return data, model, nil
}

func (s *Server) handleFormaDownload(w http.ResponseWriter, r *http.Request) {
	format, contentType := formaFormat(r.PathValue("format"))
	revision, err := formaRevisionQuery(r)
	query := r.URL.Query()
	unit := query.Get("unit")
	if format == "" || err != nil || unit != "" && (unit != "mm" || format != "stl" && format != "3mf") {
		writeFormaError(w, errFormaRequest, nil)
		return
	}
	var widthMM, depthMM float64
	if query.Has("max_width") || query.Has("max_depth") {
		var widthErr, depthErr error
		widthMM, widthErr = strconv.ParseFloat(query.Get("max_width"), 64)
		depthMM, depthErr = strconv.ParseFloat(query.Get("max_depth"), 64)
		if format != "3mf" || unit != "mm" || widthErr != nil || depthErr != nil ||
			!(widthMM > 0 && depthMM > 0) || math.IsInf(widthMM, 0) || math.IsInf(depthMM, 0) {
			writeFormaError(w, errFormaRequest, nil)
			return
		}
	}
	ctx := r.Context()
	acc, err := s.openForma(ctx, formaDownload, false)
	if err != nil {
		writeFormaError(w, err, nil)
		return
	}
	data, model, err := acc.artifact(ctx, r.PathValue("id"), revision, format)
	if err == nil && unit == "mm" && format == "stl" {
		data, err = forma.MillimeterSTL(data, model.Inspection.Unit)
	} else if err == nil && unit == "mm" && format == "3mf" {
		var scale float64
		data, scale, err = forma.Layerling3MF(ctx, data, model, widthMM, depthMM)
		if err == nil {
			err = acc.check(ctx)
		}
		if err == nil {
			w.Header().Set("X-Forma-Fit-Scale", strconv.FormatFloat(scale, 'g', -1, 64))
		}
	}
	if err != nil {
		writeFormaError(w, err, nil)
		return
	}
	disposition := "attachment"
	if format == "png" && r.URL.Query().Get("download") != "1" {
		disposition = "inline"
	}
	name := formaFilename(model.ID, model.Revision, format)
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Disposition", mime.FormatMediaType(disposition, map[string]string{"filename": name}))
	http.ServeContent(w, r, name, time.Time{}, bytes.NewReader(data))
}

func (s *Server) handleFormaDesktopSave(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Revision  int    `json:"revision"`
		Format    string `json:"format"`
		Directory string `json:"directory"`
	}
	if !decodeFormaRequest(w, r, &body) {
		return
	}
	format, _ := formaFormat(body.Format)
	dir := strings.TrimSpace(body.Directory)
	if dir == "" {
		dir = "Desktop"
	}
	if format == "" || body.Revision < 1 || !filepath.IsLocal(dir) || strings.ContainsAny(dir, "\\:\x00") || len(dir) > 1024 {
		writeFormaError(w, errFormaRequest, nil)
		return
	}
	for _, part := range strings.Split(dir, "/") {
		if part == "" || strings.HasPrefix(part, ".") {
			writeFormaError(w, errFormaRequest, nil)
			return
		}
	}
	ctx := r.Context()
	acc, err := s.openForma(ctx, formaStudio, true)
	if err != nil {
		writeFormaError(w, err, nil)
		return
	}
	data, model, err := acc.artifact(ctx, r.PathValue("id"), body.Revision, format)
	if err != nil {
		writeFormaError(w, err, nil)
		return
	}
	svc, _, err := s.getDesktopService(ctx)
	if err != nil {
		writeFormaError(w, errFormaOffline, nil)
		return
	}
	path := filepath.ToSlash(filepath.Join(dir, formaFilename(model.ID, model.Revision, format)))
	if tools.IsProtectedSystemPath(path, svc.Config().WorkspaceDir, s.ConfigSnapshot()) {
		writeFormaError(w, errFormaDenied, nil)
		return
	}
	ctx = fileutil.WithPublicationGate(ctx, func(commit func() error) error {
		return acc.publish(r.Context(), commit)
	})
	entry, err := svc.WriteFileBytesConditional(ctx, path, data, desktop.SourceUser, func(current desktop.FileWriteState) error {
		if current.Exists {
			return forma.ErrConflict
		}
		return nil
	})
	if err != nil {
		writeFormaError(w, err, nil)
		return
	}
	writeFormaJSON(w, http.StatusCreated, map[string]any{"status": "ok", "path": entry.Path, "name": entry.Name, "size": entry.Size})
}
