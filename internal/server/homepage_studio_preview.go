package server

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"aurago/internal/tools"
	"golang.org/x/net/html"
)

const homepageStudioPreviewPrefix = "/homepage-preview/"

// The capability grants read access to one site's current static output, not
// to the workspace or the Code Studio preview routes.
func homepageStudioPreviewScope(id int64, root *os.Root) string {
	digest := sha256.Sum256([]byte(filepath.Clean(root.Name())))
	return strconv.FormatInt(id, 36) + "_" + base64.RawURLEncoding.EncodeToString(digest[:])
}

func (s *Server) homepageStudioPreviewKey() ([]byte, error) {
	key, err := s.codeStudioPreviewSigningKey()
	if err != nil {
		return nil, err
	}
	return []byte(codeStudioPreviewSignature(key, "aurago/homepage-studio-preview/v1")), nil
}

func (s *Server) openHomepageStudioPreview(id int64) (*os.Root, error) {
	s.CfgMu.RLock()
	enabled, workspace := s.Cfg.Homepage.Enabled, s.Cfg.Homepage.WorkspacePath
	s.CfgMu.RUnlock()
	if !enabled || workspace == "" {
		return nil, os.ErrNotExist
	}
	return tools.OpenHomepageStudioPreview(tools.HomepageConfig{WorkspacePath: workspace}, s.HomepageRegistryDB, id)
}

func handleHomepageStudioPreviewLink(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			w.Header().Set("Allow", "GET")
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if !requireDesktopPermission(s, w, r, desktopScopeAdmin) {
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Type", "application/json")
		id, err := strconv.ParseInt(r.URL.Query().Get("site_id"), 10, 64)
		if err != nil || id <= 0 {
			jsonError(w, "Invalid site ID", http.StatusBadRequest)
			return
		}
		root, err := s.openHomepageStudioPreview(id)
		if err != nil {
			_ = json.NewEncoder(w).Encode(map[string]any{"available": false})
			return
		}
		defer root.Close()
		if _, err := tools.ReadHomepageStudioPreview(root, "index.html"); err != nil {
			_ = json.NewEncoder(w).Encode(map[string]any{"available": false})
			return
		}
		key, err := s.homepageStudioPreviewKey()
		if err != nil {
			jsonError(w, "Preview unavailable", http.StatusServiceUnavailable)
			return
		}
		token, _, err := issueCodeStudioPreviewToken(key, homepageStudioPreviewScope(id, root), time.Now())
		if err != nil {
			jsonError(w, "Preview unavailable", http.StatusServiceUnavailable)
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"available": true, "url": homepageStudioPreviewPrefix + token + "/"})
	}
}

func handleHomepageStudioPreview(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		setCodeStudioPreviewHeaders(w.Header())
		w.Header().Set("Content-Security-Policy", "sandbox allow-scripts allow-forms; frame-ancestors 'self'; base-uri 'none'; object-src 'none'")
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		token, rel, hasSlash := strings.Cut(strings.TrimPrefix(r.URL.Path, homepageStudioPreviewPrefix), "/")
		key, _ := s.homepageStudioPreviewKey()
		claims, ok := parseCodeStudioPreviewToken(key, token, time.Now())
		if !hasSlash || !ok {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		idPart, _, _ := strings.Cut(claims.Workspace, "_")
		id, err := strconv.ParseInt(idPart, 36, 64)
		if err != nil || id <= 0 {
			http.NotFound(w, r)
			return
		}
		if rel == "" || strings.HasSuffix(rel, "/") {
			rel += "index.html"
		}
		contentType := codeStudioPreviewContentType(rel)
		if contentType == "" || strings.EqualFold(path.Ext(rel), ".map") {
			http.NotFound(w, r)
			return
		}
		root, err := s.openHomepageStudioPreview(id)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		defer root.Close()
		if claims.Workspace != homepageStudioPreviewScope(id, root) {
			http.NotFound(w, r)
			return
		}
		data, err := tools.ReadHomepageStudioPreview(root, rel)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		base := homepageStudioPreviewPrefix + token + "/"
		if strings.HasPrefix(contentType, "text/html") {
			data = scopeHomepagePreviewHTML(data, base)
		} else if strings.HasPrefix(contentType, "text/css") {
			data = []byte(newHomepagePreviewScope(base).css(string(data)))
		}
		w.Header().Set("Content-Type", contentType)
		http.ServeContent(w, r, rel, time.Time{}, bytes.NewReader(data))
	}
}

// Built pages often use root-relative script and style URLs. Keep those under
// the preview capability while leaving relative and external URLs alone.
func scopeHomepagePreviewHTML(src []byte, base string) []byte {
	z := html.NewTokenizer(bytes.NewReader(src))
	scope := newHomepagePreviewScope(base)
	inStyle := false
	var out bytes.Buffer
	for {
		switch z.Next() {
		case html.ErrorToken:
			out.Write(z.Raw())
			return out.Bytes()
		case html.StartTagToken, html.SelfClosingTagToken:
			raw := append([]byte(nil), z.Raw()...)
			token := z.Token()
			inStyle = token.Data == "style"
			changed := false
			for i := range token.Attr {
				attr := &token.Attr[i]
				before := attr.Val
				switch attr.Key {
				case "href", "src", "poster", "action":
					if scope.local(attr.Val) {
						attr.Val = base + attr.Val[1:]
					}
				case "srcset", "imagesrcset":
					attr.Val = scope.srcset(attr.Val)
				case "style":
					attr.Val = scope.css(attr.Val)
				}
				changed = changed || attr.Val != before
			}
			if changed {
				out.WriteString(token.String())
			} else {
				out.Write(raw)
			}
		case html.EndTagToken:
			inStyle = false
			out.Write(z.Raw())
		case html.TextToken:
			if inStyle {
				out.WriteString(scope.css(string(z.Raw())))
			} else {
				out.Write(z.Raw())
			}
		default:
			out.Write(z.Raw())
		}
	}
}
