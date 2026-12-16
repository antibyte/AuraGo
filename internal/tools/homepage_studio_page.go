package tools

import (
	"bytes"
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"log/slog"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"unicode"
	"unicode/utf8"

	"aurago/internal/security"
	"golang.org/x/net/html"
)

// Builder documents are self-contained static pages. The trailing digest
// detects edits outside Studio, even if they precede the next editor session.
// It is not an authenticity claim. The editor never mounts file HTML.
const studioPagePrefix = "<!doctype html>\n<!-- AuraGo Builder v1 -->\n"
const studioPageFooter = "\n<!-- AuraGo SHA256 "
const studioPageModel = "<template id=\"aurago-page\">"

var (
	studioPageName         = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,62}\.html$`)
	ErrStudioPageConflict  = errors.New("page is not an unchanged builder page")
	ErrStudioPageInvalid   = errors.New("invalid builder page")
	ErrStudioPageUncertain = errors.New("builder save could not be confirmed")
)

type HomepageStudioPage struct {
	SiteID  int64    `json:"site_id"`
	Page    string   `json:"page"`
	Version string   `json:"version"`
	HTML    string   `json:"html,omitempty"`
	Pages   []string `json:"pages,omitempty"`
}

func validStudioPageName(name string) bool {
	return studioPageName.MatchString(name) && filepath.IsLocal(name) && !hereNowSensitivePath(name) && !homepageNonPublicArtifact(name)
}

// studioCSSAllowed reports whether style text loads nothing: no imports, no image functions, and url() only for
// embedded images. The renderer never emits a backslash, so none is accepted (it could hide any of these words).
func studioCSSAllowed(css string) bool {
	css = strings.ToLower(css)
	if strings.Contains(css, "\\") {
		return false
	}
	for _, word := range []string{"@import", "image-set(", "image(", "cross-fade(", "src("} {
		if strings.Contains(css, word) {
			return false
		}
	}
	for rest := css; ; {
		_, after, found := strings.Cut(rest, "url(")
		if !found {
			return true
		}
		value := strings.TrimLeft(after, " \t\r\n\f")
		if value != "" && (value[0] == '"' || value[0] == '\'') {
			value = value[1:]
		}
		if !strings.HasPrefix(value, "data:image/") {
			return false
		}
		rest = after
	}
}

// Only the static subset emitted by the renderer may be submitted. In
// particular, no linked resources, event attributes, scripts or forms.
func validStudioPage(source string) bool {
	if len(source) > maxHomepageWriteFileSize-128 || !utf8.ValidString(source) || !strings.HasPrefix(source, studioPagePrefix) {
		return false
	}
	_, model, ok := strings.Cut(source, studioPageModel)
	model, closed := strings.CutSuffix(model, "</template>\n</body></html>")
	if !ok || !closed || !strings.HasPrefix(model, "{") || strings.Contains(model, "<") || !json.Valid([]byte(model)) {
		return false
	}
	if _, err := (&hereNowSecretScanner{}).Write([]byte(source)); err != nil || security.Scrub(security.RedactSensitiveInfo(source)) != source {
		return false
	}
	z := html.NewTokenizer(strings.NewReader(source))
	inStyle := false
	for {
		tt := z.Next()
		if inStyle && tt != html.ErrorToken && !studioCSSAllowed(string(z.Raw())) {
			return false
		}
		switch tt {
		case html.EndTagToken:
			if name, _ := z.TagName(); string(name) == "style" {
				inStyle = false
			}
		case html.ErrorToken:
			return z.Err() == io.EOF
		case html.StartTagToken, html.SelfClosingTagToken:
			name, more := z.TagName()
			switch string(name) {
			case "html", "head", "meta", "title", "style", "body", "main", "section", "div", "header", "nav", "footer", "h1", "h2", "h3", "p", "span", "a", "img", "figure", "figcaption", "blockquote", "cite", "ul", "ol", "li", "strong", "small", "details", "summary", "hr", "br", "template", "article":
			default:
				return false
			}
			inStyle = string(name) == "style"
			for more {
				key, raw, next := z.TagAttr()
				more = next
				switch string(key) {
				case "lang", "name", "content", "class", "id", "alt", "aria-hidden", "aria-label", "rel", "open":
				case "charset":
					if !strings.EqualFold(string(raw), "utf-8") {
						return false
					}
				case "style":
					if !studioCSSAllowed(string(raw)) {
						return false
					}
				case "src":
					if string(name) != "img" || !(bytes.HasPrefix(raw, []byte("data:image/webp;base64,")) || bytes.HasPrefix(raw, []byte("data:image/jpeg;base64,")) || bytes.HasPrefix(raw, []byte("data:image/png;base64,"))) {
						return false
					}
				case "href":
					href := string(raw)
					if string(name) != "a" || !(strings.HasPrefix(href, "#") || strings.HasPrefix(href, "https://") || strings.HasPrefix(href, "http://") || strings.HasPrefix(href, "mailto:") || strings.HasPrefix(href, "tel:") || validStudioPageName(href)) {
						return false
					}
				default:
					return false
				}
			}
		}
	}
}

func studioPageProject(cfg HomepageConfig, db *sql.DB, id int64) (string, error) {
	site, err := homepageSiteStatusLookup(db, id)
	if err != nil || site.Status == "archived" || !homepageSiteInWorkspace(site, cfg) {
		return "", ErrStudioPageConflict
	}
	dir, err := NormalizeHomepageProjectIdentity(site.ProjectDir, false)
	if err != nil || dir != site.ProjectDir || hereNowSensitivePath(dir) || homepageNonPublicArtifact(dir) || hereNowSkipDirectory(dir) {
		return "", ErrStudioPageConflict
	}
	return dir, nil
}

func readStudioPage(root *os.Root, name string) (string, string, error) {
	info, err := root.Lstat(name)
	if err != nil || !info.Mode().IsRegular() || info.Size() > maxHomepageWriteFileSize {
		return "", "", ErrStudioPageConflict
	}
	file, err := ReadHomepageStudioPreview(root, name)
	if err != nil {
		return "", "", ErrStudioPageConflict
	}
	content, footer, found := strings.Cut(string(file), studioPageFooter)
	if !found || !strings.HasPrefix(content, studioPagePrefix) || footer != hashContent([]byte(content))+" -->" {
		return "", "", ErrStudioPageConflict
	}
	return content, hashContent(file), nil
}

func LoadHomepageStudioPage(cfg HomepageConfig, db *sql.DB, id int64, name string) (HomepageStudioPage, error) {
	var page HomepageStudioPage
	if strings.TrimSpace(cfg.WorkspacePath) == "" || !validStudioPageName(name) || id <= 0 {
		return page, ErrStudioPageInvalid
	}
	dir, err := studioPageProject(cfg, db, id)
	if err != nil {
		return page, err
	}
	root, err := openHomepageBuildRoot(cfg, dir, ".")
	if err != nil {
		return page, ErrStudioPageConflict
	}
	defer root.Close()
	source, version, err := readStudioPage(root, name)
	if err != nil || !validStudioPage(source) {
		return page, ErrStudioPageConflict
	}
	page = HomepageStudioPage{SiteID: id, Page: name, Version: version, HTML: source}
	// Only list regular top-level HTML candidates. Revalidate each before opening.
	folder, err := root.Open(".")
	if err != nil {
		return page, err
	}
	defer folder.Close()
	entries, err := folder.ReadDir(10001)
	if err != nil || len(entries) > 10000 {
		return page, ErrStudioPageConflict
	}
	for _, entry := range entries {
		if entry.Type().IsRegular() && validStudioPageName(entry.Name()) {
			page.Pages = append(page.Pages, entry.Name())
		}
	}
	sort.Strings(page.Pages)
	return page, nil
}

func studioPageDir(source string) string {
	_, title, _ := strings.Cut(source, "<title>")
	title, _, _ = strings.Cut(title, "</title>")
	var slug []rune
	for _, ch := range strings.ToLower(title) {
		if len(slug) >= 30 {
			break
		}
		if unicode.IsLetter(ch) || unicode.IsNumber(ch) {
			slug = append(slug, ch)
		} else if len(slug) > 0 && slug[len(slug)-1] != '-' {
			slug = append(slug, '-')
		}
	}
	prefix := strings.TrimRight(string(slug), "-")
	if prefix == "" {
		prefix = "site"
	}
	return prefix + "-" + strings.ToLower(rand.Text()[:10])
}

func SaveHomepageStudioPage(cfg HomepageConfig, db *sql.DB, page HomepageStudioPage, logger *slog.Logger) (HomepageStudioPage, error) {
	var saved HomepageStudioPage
	if strings.TrimSpace(cfg.WorkspacePath) == "" || page.SiteID < 0 || !validStudioPageName(page.Page) || !validStudioPage(page.HTML) {
		return saved, ErrStudioPageInvalid
	}
	create := page.SiteID == 0
	op := HomepageOperation{ProjectID: page.SiteID, Name: "write_file", Reason: "Saved " + page.Page + " in the Homepage Studio visual editor", Actor: "user", Source: "homepage_studio", FilesMayChange: true}
	if create {
		if page.Page != "index.html" || page.Version != "" {
			return saved, ErrStudioPageInvalid
		}
		op.Name = "init_project"
		op.ProjectDir = studioPageDir(page.HTML)
	} else {
		dir, err := studioPageProject(cfg, db, page.SiteID)
		if err != nil {
			return saved, err
		}
		op.ProjectDir = dir
	}
	data := []byte(page.HTML + studioPageFooter + hashContent([]byte(page.HTML)) + " -->")
	var writeErr error
	raw := ExecuteHomepageOperation(cfg, db, op, logger, func(locked HomepageConfig) string {
		writeErr = writeStudioPage(locked, op.ProjectDir, page, data)
		if writeErr != nil {
			return ErrorJSON("Could not save builder page")
		}
		return `{"status":"success"}`
	})
	var result struct {
		Status        string `json:"status"`
		SiteID        int64  `json:"managed_site_id"`
		LedgerUpdated bool   `json:"ledger_updated"`
	}
	if json.Unmarshal([]byte(raw), &result) != nil || result.Status == "partial_success" {
		return saved, ErrStudioPageUncertain
	}
	if writeErr != nil {
		return saved, writeErr
	}
	if result.Status != "success" || !result.LedgerUpdated || result.SiteID <= 0 {
		return saved, ErrStudioPageUncertain
	}
	return HomepageStudioPage{SiteID: result.SiteID, Page: page.Page, Version: hashContent(data)}, nil
}

// Check the precondition under the same workspace lock as agent file edits.
func writeStudioPage(cfg HomepageConfig, dir string, page HomepageStudioPage, data []byte) error {
	if cfg.ManagedProjectDir != dir {
		return ErrStudioPageConflict
	}
	if page.SiteID == 0 {
		// The Desktop may be the first workspace user on a host without Docker.
		if err := os.MkdirAll(cfg.WorkspacePath, 0755); err != nil {
			return err
		}
		workspace, err := os.OpenRoot(cfg.WorkspacePath)
		if err != nil {
			return err
		}
		defer workspace.Close()
		if err = workspace.Mkdir(dir, 0755); err != nil {
			return err
		}
	}
	root, err := openHomepageBuildRoot(cfg, dir, ".")
	if err != nil {
		return ErrStudioPageConflict
	}
	defer root.Close()
	if page.Page != "index.html" {
		if _, _, err = readStudioPage(root, "index.html"); err != nil {
			return ErrStudioPageConflict
		}
	}
	if page.Version == "" {
		if _, err = root.Lstat(page.Page); !errors.Is(err, fs.ErrNotExist) || (page.SiteID != 0 && page.Page == "index.html") {
			return ErrStudioPageConflict
		}
	} else {
		_, version, err := readStudioPage(root, page.Page)
		if err != nil || version != page.Version {
			return ErrStudioPageConflict
		}
	}
	return writeHomepageRevisionFile(cfg.Context, root, page.Page, data, 0)
}
