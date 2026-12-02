package unkernel

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	stdhtml "html"
	"regexp"
	"strings"
)

// policyDirectives is the page's own Content-Security-Policy: design §4.3, as measured by the Stage 1 spike (finding
// F5 of plans/2026-12-01-unkernel-stage1-hosting.md). connect-src 'self' keeps every fetch of the page on AuraGo's
// origin, including anything the patch set misses. data: in font-src and media-src covers assets Vite inlines.
var policyDirectives = []string{
	"default-src 'self'",
	"script-src 'self' 'wasm-unsafe-eval'",
	"worker-src 'self' blob:",
	"connect-src 'self'",
	"img-src 'self' data: blob:",
	"media-src 'self' data: blob:",
	"style-src 'self' 'unsafe-inline'",
	"font-src 'self' data:",
	"frame-src 'self'",
	"frame-ancestors 'self'",
	"object-src 'none'",
	"base-uri 'self'",
	"form-action 'self'",
}

// Policy returns the page policy with scriptSources (from InlineScriptSources) added to script-src.
func Policy(scriptSources []string) string {
	directives := append([]string(nil), policyDirectives...)
	if len(scriptSources) > 0 {
		for i, d := range directives {
			if strings.HasPrefix(d, "script-src ") {
				directives[i] = d + " " + strings.Join(scriptSources, " ")
			}
		}
	}
	return strings.Join(directives, "; ")
}

var (
	inlineScriptPattern = regexp.MustCompile(`(?is)<script\b([^>]*)>(.*?)</script\s*>`)
	srcAttributePattern = regexp.MustCompile(`(?i)\ssrc\s*=`)
	eventHandlerPattern = regexp.MustCompile(`(?i)\son[a-z]+\s*=\s*(?:"([^"]*)"|'([^']*)')`)
)

// InlineScriptSources returns the script-src sources the inline code of html needs: a 'sha256-…' source per inline
// <script> and, when the markup has inline event handlers (upstream index.html has onclick="location.reload()" on
// its boot error card), 'unsafe-hashes' plus a source per handler. Browsers hash the text after the HTML parser
// turned CR LF and lone CR into LF, and handler values after decoding character references, so this does the same.
func InlineScriptSources(html []byte) []string {
	text := bytes.ReplaceAll(html, []byte("\r\n"), []byte("\n"))
	text = bytes.ReplaceAll(text, []byte("\r"), []byte("\n"))
	var out []string
	seen := map[string]bool{}
	add := func(source string) {
		if !seen[source] {
			seen[source] = true
			out = append(out, source)
		}
	}
	for _, m := range inlineScriptPattern.FindAllSubmatch(text, -1) {
		if !srcAttributePattern.Match(m[1]) {
			add(sourceHash(m[2]))
		}
	}
	var handlers []string
	for _, m := range eventHandlerPattern.FindAllSubmatch(inlineScriptPattern.ReplaceAll(text, nil), -1) {
		value := m[1]
		if value == nil {
			value = m[2]
		}
		handlers = append(handlers, sourceHash([]byte(stdhtml.UnescapeString(string(value)))))
	}
	if len(handlers) > 0 {
		add("'unsafe-hashes'")
		for _, h := range handlers {
			add(h)
		}
	}
	return out
}

func sourceHash(code []byte) string {
	sum := sha256.Sum256(code)
	return "'sha256-" + base64.StdEncoding.EncodeToString(sum[:]) + "'"
}
