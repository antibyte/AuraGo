package desktop

import (
	"bytes"
	"fmt"
	"io/fs"
	"path/filepath"
	"regexp"
	"strings"
)

var nasscadExternalScriptPattern = regexp.MustCompile(`(?is)<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>\s*</script>`)
var nasscadMonolithBoundaryPattern = regexp.MustCompile(`(?is)<script\b[^>]*>|</script\s*>|</body\s*>|</html\s*>`)

func isNasscadInlineSiblingAsset(src string) bool {
	src = strings.TrimSpace(src)
	if src == "" || strings.Contains(src, "://") || strings.HasPrefix(src, "//") || strings.HasPrefix(src, "/") {
		return false
	}
	if strings.Contains(src, "..") || strings.Contains(src, `\`) {
		return false
	}
	ext := strings.ToLower(filepath.Ext(src))
	return ext == ".js" || ext == ".mjs"
}

func nasscadMonolithInsertionPoint(html []byte) int {
	inScript := false
	bodyClose, htmlClose := -1, -1
	for _, loc := range nasscadMonolithBoundaryPattern.FindAllIndex(html, -1) {
		tag := bytes.ToLower(html[loc[0]:loc[1]])
		if inScript {
			if bytes.HasPrefix(tag, []byte("</script")) {
				inScript = false
			}
			continue
		}
		switch {
		case bytes.HasPrefix(tag, []byte("<script")):
			inScript = true
		case bytes.HasPrefix(tag, []byte("</body")):
			bodyClose = loc[0]
		case bytes.HasPrefix(tag, []byte("</html")):
			htmlClose = loc[0]
		}
	}
	if bodyClose >= 0 {
		return bodyClose
	}
	if htmlClose >= 0 {
		return htmlClose
	}
	return len(html)
}

func buildMonolithicNasscadHTML(indexHTML []byte, assets fs.FS, assetPrefix string) ([]byte, error) {
	if len(indexHTML) == 0 {
		return nil, fmt.Errorf("bundled nasscad index is empty")
	}
	assetPrefix = strings.TrimSuffix(strings.TrimSpace(assetPrefix), "/")
	var firstErr error
	out := nasscadExternalScriptPattern.ReplaceAllFunc(indexHTML, func(match []byte) []byte {
		parts := nasscadExternalScriptPattern.FindSubmatch(match)
		if len(parts) != 2 {
			return match
		}
		src := strings.TrimSpace(string(parts[1]))
		if !isNasscadInlineSiblingAsset(src) {
			return match
		}
		assetPath := assetPrefix + "/" + filepath.ToSlash(src)
		data, err := fs.ReadFile(assets, assetPath)
		if err != nil {
			if firstErr == nil {
				firstErr = fmt.Errorf("read bundled nasscad asset %s: %w", src, err)
			}
			return match
		}
		var buf bytes.Buffer
		buf.WriteString("<script>\n")
		buf.Write(data)
		buf.WriteString("\n</script>")
		return buf.Bytes()
	})
	if firstErr != nil {
		return out, firstErr
	}
	manifoldPath := assetPrefix + "/nasscad-manifold-wasm.js"
	manifold, err := fs.ReadFile(assets, manifoldPath)
	if err != nil {
		return out, fmt.Errorf("read bundled nasscad asset nasscad-manifold-wasm.js: %w", err)
	}
	if bytes.Contains(bytes.ToLower(manifold), []byte("</script")) {
		return out, fmt.Errorf("bundled nasscad Manifold loader contains an HTML script terminator")
	}
	bodyClose := nasscadMonolithInsertionPoint(out)
	inlineManifold := make([]byte, 0, len(manifold)+len("<script>\n\n</script>\n"))
	inlineManifold = append(inlineManifold, []byte("<script>\n")...)
	inlineManifold = append(inlineManifold, manifold...)
	inlineManifold = append(inlineManifold, []byte("\n</script>\n")...)
	monolith := make([]byte, 0, len(out)+len(inlineManifold))
	monolith = append(monolith, out[:bodyClose]...)
	monolith = append(monolith, inlineManifold...)
	monolith = append(monolith, out[bodyClose:]...)
	out = monolith
	if !bytes.Contains(out, []byte("THREE")) {
		return out, fmt.Errorf("bundled nasscad html is missing inlined THREE runtime")
	}
	if !bytes.Contains(out, []byte("function nasLog")) {
		return out, fmt.Errorf("bundled nasscad html is missing inlined nasLog runtime")
	}
	return out, nil
}
