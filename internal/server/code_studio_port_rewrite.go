package server

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"golang.org/x/net/html"
)

// In path mode the server believes that it stands at the root of its host. Its HTML and
// CSS are changed on their way, so that addresses from the root get the prefix. An import
// map does the same for the modules of a page, without a change to JavaScript, and
// code_studio_port_shim.js for what scripts do later.

const (
	codeStudioPortRewriteLimit = 4 << 20   // of one style sheet or of one piece of HTML
	codeStudioPortCSSPiece     = 256 << 10 // changed at a time
	// codeStudioPortAttributes: a tag with more of them passes as it is. No page has that many.
	codeStudioPortAttributes = 1000
)

// codeStudioPortURLs translates addresses of the server into those of its page.
type codeStudioPortURLs struct {
	prefix string // path mode: "/code-studio-port/<token>"
	origin string // the other modes: the own origin of the page
	port   int

	base  codeStudioPortAddress // what the server believes to be asked for
	home  codeStudioPortAddress // AuraGo
	names []string              // the hosts of AuraGo
	local bool                  // every name of this machine is one of them
}

// page translates one address in a page. Relative ones and those of other hosts stay: only
// the browser knows what they are relative to, and a link of the page carries no login.
func (u codeStudioPortURLs) page(raw string) string {
	target := strings.TrimLeftFunc(raw, func(r rune) bool { return r <= ' ' })
	if rest, own := u.own(target); own {
		return u.prefix + u.origin + rest
	}
	if u.prefix == "" || !strings.HasPrefix(target, "/") || strings.HasPrefix(target, "//") || strings.HasPrefix(target, `/\`) ||
		target == u.prefix || strings.HasPrefix(target, u.prefix+"/") {
		return raw
	}
	return u.prefix + target
}

// own cuts the origin of the server from an absolute address.
func (u codeStudioPortURLs) own(target string) (rest string, ok bool) {
	for _, scheme := range []string{"http://", "https://", "//"} {
		if len(target) < len(scheme) || !strings.EqualFold(target[:len(scheme)], scheme) {
			continue
		}
		authority := target[len(scheme):]
		if end := strings.IndexAny(authority, `/?#\`); end >= 0 {
			authority, rest = authority[:end], authority[end:]
		}
		host, port := authority, "80"
		if at := strings.LastIndexByte(authority, ':'); at > strings.LastIndexByte(authority, ']') {
			host, port = authority[:at], authority[at+1:]
		}
		if port != strconv.Itoa(u.port) || !slices.Contains([]string{"localhost", "127.0.0.1", "[::1]", "0.0.0.0"}, strings.ToLower(host)) {
			return "", false
		}
		if !strings.HasPrefix(rest, "/") {
			rest = "/" + rest
		}
		return rest, true
	}
	return "", false
}

var codeStudioPortCSSAddress = regexp.MustCompile(`(?i)(\burl\(\s*["']?|@import\s+["'])([^"')\s]+)`)

func (u codeStudioPortURLs) css(text string) string {
	return codeStudioPortCSSAddress.ReplaceAllStringFunc(text, func(found string) string {
		parts := codeStudioPortCSSAddress.FindStringSubmatch(found)
		return parts[1] + u.page(parts[2])
	})
}

// srcset translates "/a.png 1x, /b.png 2x". An address can hold commas, but not end with one.
func (u codeStudioPortURLs) srcset(value string) string {
	var out strings.Builder
	for rest := value; rest != ""; {
		start := strings.IndexFunc(rest, func(r rune) bool { return r > ' ' && r != ',' })
		if start < 0 {
			out.WriteString(rest)
			break
		}
		out.WriteString(rest[:start])
		rest = rest[start:]
		end := strings.IndexFunc(rest, func(r rune) bool { return r <= ' ' })
		if end < 0 {
			end = len(rest)
		}
		address := strings.TrimRight(rest[:end], ",")
		out.WriteString(u.page(address))
		rest = rest[len(address):]
		if len(address) == end { // descriptors follow, up to the next comma
			next := strings.IndexByte(rest, ',')
			if next < 0 {
				next = len(rest)
			}
			out.WriteString(rest[:next])
			rest = rest[next:]
		}
	}
	return out.String()
}

// rewriteBody changes HTML and CSS while they pass. HTML is not collected first: a page
// that arrives in parts is shown in parts. The work ends with ctx.
func (u codeStudioPortURLs) rewriteBody(ctx context.Context, r *http.Request, resp *http.Response) {
	media, params, _ := mime.ParseMediaType(resp.Header.Get("Content-Type"))
	encoding := strings.ToLower(resp.Header.Get("Content-Encoding"))
	if (media != "text/html" && media != "text/css") || (encoding != "" && encoding != "identity") ||
		strings.HasPrefix(strings.ToLower(params["charset"]), "utf-16") ||
		resp.StatusCode == http.StatusPartialContent || resp.StatusCode == http.StatusSwitchingProtocols {
		return
	}
	for _, name := range []string{"Content-Length", "Etag", "Accept-Ranges", "Digest", "Content-Digest", "Repr-Digest", "Content-Md5"} {
		resp.Header.Del(name)
	}
	resp.ContentLength = -1
	if r.Method == http.MethodHead || resp.StatusCode == http.StatusNoContent || resp.StatusCode == http.StatusNotModified {
		return
	}
	source := resp.Body
	read, write := io.Pipe()
	resp.Body = codeStudioPortBody{read, source}
	stop := context.AfterFunc(ctx, func() { _ = write.CloseWithError(ctx.Err()) }) // whoever reads is free at once
	go func() {
		defer stop()
		err := errCodeStudioPortRewrite
		defer func() {
			// The text comes from the workspace, and a panic here would end AuraGo.
			_ = recover()
			_ = write.CloseWithError(err)
		}()
		out := bufio.NewWriterSize(write, 32<<10)
		if media == "text/css" {
			err = u.copyCSS(ctx, out, source)
		} else {
			err = (&codeStudioPortHTML{urls: u, out: out, document: codeStudioPortNavigation(r)}).copy(ctx, source)
		}
		if flushed := out.Flush(); err == nil {
			err = flushed
		}
	}()
}

var errCodeStudioPortRewrite = errors.New("the page could not be changed")

type codeStudioPortBody struct {
	*io.PipeReader
	source io.Closer
}

func (b codeStudioPortBody) Close() error {
	_ = b.PipeReader.Close()
	return b.source.Close()
}

// codeStudioPortNavigation tells a page from HTML that a script asked for. Browsers send
// Sec-Fetch-Dest only to secure addresses.
func codeStudioPortNavigation(r *http.Request) bool {
	switch r.Header.Get("Sec-Fetch-Dest") {
	case "document", "iframe", "frame", "embed", "object":
		return true
	case "":
		return r.Header.Get("Upgrade-Insecure-Requests") == "1"
	}
	return false
}

func (u codeStudioPortURLs) copyCSS(ctx context.Context, out io.Writer, source io.Reader) error {
	text, err := io.ReadAll(io.LimitReader(source, codeStudioPortRewriteLimit+1))
	if len(text) <= codeStudioPortRewriteLimit {
		for rest := text; len(rest) > 0 && ctx.Err() == nil; {
			piece := rest
			if len(rest) > codeStudioPortCSSPiece {
				// Should this cut an address, its start still is in one piece, and css changes that.
				if end := bytes.IndexAny(rest[codeStudioPortCSSPiece:], ";}"); end >= 0 {
					piece = rest[:codeStudioPortCSSPiece+end+1]
				}
			}
			rest = rest[len(piece):]
			if _, written := io.WriteString(out, u.css(string(piece))); written != nil {
				return written
			}
		}
		return errors.Join(err, ctx.Err())
	}
	if _, err := out.Write(text); err != nil {
		return err
	}
	_, err = io.Copy(out, source)
	return err
}

// codeStudioPortHTML copies HTML and changes only the values of attributes, style sheets
// and import maps. Everything else passes byte by byte.
type codeStudioPortHTML struct {
	urls     codeStudioPortURLs
	out      *bufio.Writer
	document bool // a page, which gets script and import map

	shim    bool   // written
	modules bool   // the import map is written
	based   bool   // the page has named the base of its addresses
	held    []byte // the start tag of a script, until its text is known
	inside  string // "style", "script" or "importmap", whose text comes next
}

// codeStudioPortFlush passes on what is ready before it waits for more.
type codeStudioPortFlush struct {
	io.Reader
	out *bufio.Writer
}

func (f codeStudioPortFlush) Read(p []byte) (int, error) {
	if err := f.out.Flush(); err != nil {
		return 0, err
	}
	return f.Reader.Read(p)
}

func (h *codeStudioPortHTML) copy(ctx context.Context, source io.Reader) error {
	in := bufio.NewReader(codeStudioPortFlush{source, h.out})
	if mark, _ := in.Peek(2); bytes.Equal(mark, []byte{0xfe, 0xff}) || bytes.Equal(mark, []byte{0xff, 0xfe}) {
		_, err := io.Copy(h.out, in) // UTF-16
		return err
	}
	z := html.NewTokenizer(in)
	z.SetMaxBuf(codeStudioPortRewriteLimit)
	for {
		kind := z.Next()
		raw := z.Raw()
		if ctx.Err() != nil {
			return ctx.Err()
		}
		switch kind {
		case html.ErrorToken:
			h.release()
			_, _ = h.out.Write(raw)
			if err := z.Err(); err != html.ErrBufferExceeded {
				if err == io.EOF {
					err = nil
				}
				return err
			}
			_, _ = h.out.Write(z.Buffered())
			_, err := io.Copy(h.out, in)
			return err
		case html.TextToken:
			h.text(raw)
		case html.StartTagToken, html.SelfClosingTagToken:
			h.release()
			raw = slices.Clone(raw) // TagName changes letters in place
			name, _ := z.TagName()
			h.start(string(name), raw)
		case html.EndTagToken:
			h.release()
			h.inside = ""
			raw = slices.Clone(raw)
			if name, _ := z.TagName(); string(name) == "head" {
				h.addModules()
			}
			_, _ = h.out.Write(raw)
		default:
			_, _ = h.out.Write(raw)
		}
	}
}

// release writes a held start tag whose element has no text.
func (h *codeStudioPortHTML) release() {
	_, _ = h.out.Write(h.held)
	h.held = nil
}

func (h *codeStudioPortHTML) text(raw []byte) {
	inside := h.inside
	h.inside = ""
	switch inside {
	case "style":
		_, _ = h.out.WriteString(h.urls.css(string(raw)))
		return
	case "importmap":
		if merged, ok := h.urls.importMap(string(raw)); ok {
			h.modules = true
			raw = []byte(merged)
		} else {
			h.addModules()
		}
	case "script":
		if bytes.Contains(raw, []byte("import(")) {
			h.addModules()
		}
	default:
		if strings.TrimLeft(string(raw), "\xef\xbb\xbf \t\r\n\f") != "" {
			h.addShim()
		}
	}
	h.release()
	_, _ = h.out.Write(raw)
}

func (h *codeStudioPortHTML) start(name string, raw []byte) {
	if name == "html" {
		_, _ = h.out.Write(raw)
		return
	}
	if name == "head" {
		_, _ = h.out.Write(raw)
		h.addShim()
		return
	}
	h.addShim()
	tag, few := scanCodeStudioPortTag(raw)
	switch name {
	case "base":
		if tag.has("href") && !h.based {
			h.based = true
			if base, ok := h.urls.base.resolve(tag.get("href")); ok && base.other == "" {
				h.urls.base = base
			}
		}
	case "body":
		h.addModules()
	case "style":
		h.inside = "style"
	case "link":
		if strings.Contains(strings.ToLower(tag.get("rel")), "modulepreload") {
			h.addModules()
		}
	case "meta":
		equiv := strings.ToLower(strings.TrimSpace(tag.get("http-equiv")))
		if strings.HasPrefix(equiv, "content-security-policy") {
			return // it would keep the script out, like the header
		}
	case "script":
		switch kind := strings.ToLower(strings.TrimSpace(tag.get("type"))); {
		case kind == "importmap":
			h.inside = "importmap"
		case kind == "module":
			h.addModules()
		case !tag.has("src"):
			h.inside = "script"
		}
	}
	changed := raw
	if few {
		changed = h.urls.tag(name, tag)
	}
	if h.document && (h.inside == "script" || h.inside == "importmap") {
		h.held = changed
		return
	}
	if h.inside != "style" {
		h.inside = ""
	}
	_, _ = h.out.Write(changed)
}

func (h *codeStudioPortHTML) addShim() {
	if h.document && !h.shim {
		h.shim = true
		_, _ = h.out.WriteString(`<script src="` + h.urls.prefix + codeStudioPortShimPath + `" data-prefix="` + h.urls.prefix +
			`" data-port="` + strconv.Itoa(h.urls.port) + `"></script>`)
	}
}

// addModules writes the import map. That waits for the first module, because browsers
// without support for several maps take only one, and that can be the page's own.
func (h *codeStudioPortHTML) addModules() {
	if h.document && !h.modules {
		h.modules = true
		own, _ := h.urls.importMap("{}")
		_, _ = h.out.WriteString(`<script type="importmap">` + own + `</script>`)
	}
}

// importMap adds the prefix to an import map: modules that name another one from the root
// get it from the server. The longer key keeps an address that has the prefix as it is.
func (u codeStudioPortURLs) importMap(text string) (string, bool) {
	var all map[string]json.RawMessage
	if json.Unmarshal([]byte(text), &all) != nil || all == nil {
		return "", false
	}
	imports := map[string]any{}
	scopes := map[string]map[string]any{}
	integrity := map[string]any{}
	for key, into := range map[string]any{"imports": &imports, "scopes": &scopes, "integrity": &integrity} {
		// null would replace the maps by nil ones
		if raw, ok := all[key]; ok && !bytes.Equal(raw, []byte("null")) && json.Unmarshal(raw, into) != nil {
			return "", false
		}
	}
	addresses := func(entries map[string]any) map[string]any {
		for name, address := range entries {
			if text, ok := address.(string); ok {
				entries[name] = u.page(text)
			}
		}
		return entries
	}
	imports = addresses(imports)
	for _, root := range []string{"/", u.prefix + "/"} {
		if _, taken := imports[root]; !taken {
			imports[root] = u.prefix + "/"
		}
	}
	set := func(key string, value any) { all[key], _ = json.Marshal(value) }
	set("imports", imports)
	if len(scopes) > 0 {
		moved := map[string]any{}
		for scope, entries := range scopes {
			moved[u.page(scope)] = addresses(entries)
		}
		set("scopes", moved)
	}
	if len(integrity) > 0 {
		moved := map[string]any{}
		for address, hash := range integrity {
			moved[u.page(address)] = hash
		}
		set("integrity", moved)
	}
	merged, err := json.Marshal(all) // escapes what would end the script
	return string(merged), err == nil
}

// ---- tags ----

type codeStudioPortAttr struct {
	name                 string
	start, end           int // with the name and the quotes
	valueStart, valueEnd int // without the quotes
}

type codeStudioPortTag struct {
	raw   []byte
	attrs []codeStudioPortAttr // of each name the first one: later ones do not count
	at    map[string]int
}

// scanCodeStudioPortTag finds the attributes of a start tag as the HTML standard does.
// The tokenizer gives their values, but not where they stand. It is false for a tag with
// more than codeStudioPortAttributes, of which it knows only those.
func scanCodeStudioPortTag(raw []byte) (codeStudioPortTag, bool) {
	space := func(c byte) bool { return c == ' ' || c == '\t' || c == '\n' || c == '\r' || c == '\f' }
	i, end := 1, len(raw)-1 // between "<" and ">"
	for i < end && !space(raw[i]) && raw[i] != '/' {
		i++
	}
	tag := codeStudioPortTag{raw: raw, at: map[string]int{}}
	for count := 0; ; count++ {
		for i < end && (space(raw[i]) || raw[i] == '/') {
			i++
		}
		if i >= end || count == codeStudioPortAttributes {
			return tag, i >= end
		}
		a := codeStudioPortAttr{start: i}
		for i++; i < end && !space(raw[i]) && raw[i] != '/' && raw[i] != '='; i++ {
		}
		a.name, a.end = string(asciiLower(raw[a.start:i])), i
		next := i
		for next < end && space(raw[next]) {
			next++
		}
		if next < end && raw[next] == '=' {
			for next++; next < end && space(raw[next]); next++ {
			}
			if next < end && (raw[next] == '"' || raw[next] == '\'') {
				a.valueStart = next + 1
				length := bytes.IndexByte(raw[a.valueStart:end], raw[next])
				if length < 0 {
					length = end - a.valueStart
				}
				a.valueEnd = a.valueStart + length
				a.end = min(a.valueEnd+1, end)
			} else {
				a.valueStart = next
				for next < end && !space(raw[next]) {
					next++
				}
				a.valueEnd, a.end = next, next
			}
			i = a.end
		}
		if _, again := tag.at[a.name]; !again {
			tag.at[a.name] = len(tag.attrs)
			tag.attrs = append(tag.attrs, a)
		}
	}
}

// asciiLower keeps the length, unlike bytes.ToLower.
func asciiLower(text []byte) []byte {
	lower := slices.Clone(text)
	for i, c := range lower {
		if 'A' <= c && c <= 'Z' {
			lower[i] = c + 'a' - 'A'
		}
	}
	return lower
}

func (t codeStudioPortTag) has(name string) bool {
	_, ok := t.at[name]
	return ok
}

func (t codeStudioPortTag) get(name string) string {
	if at, ok := t.at[name]; ok {
		return html.UnescapeString(string(t.raw[t.attrs[at].valueStart:t.attrs[at].valueEnd]))
	}
	return ""
}

// tag returns the start tag with the addresses of the page.
func (u codeStudioPortURLs) tag(name string, tag codeStudioPortTag) []byte {
	var out []byte
	done := 0
	own := false
	for _, key := range []string{"src", "href"} {
		value := tag.get(key)
		own = own || (tag.has(key) && u.page(value) != value)
	}
	for _, a := range tag.attrs {
		value := tag.get(a.name)
		changed, keep := value, true
		switch a.name {
		case "href", "src", "action", "formaction", "poster", "background", "xlink:href":
			changed = u.page(value)
		case "data":
			if name == "object" {
				changed = u.page(value)
			}
		case "srcset", "imagesrcset":
			changed = u.srcset(value)
		case "style":
			changed = u.css(value)
		case "integrity":
			keep = !own // a style sheet has changed
		case "ping":
			keep = false // it reports the address of the page, and that holds the token
		case "referrerpolicy":
			changed = "no-referrer"
		case "crossorigin":
			if own && strings.EqualFold(value, "use-credentials") {
				changed = "anonymous"
			}
		case "content":
			if name == "meta" && strings.EqualFold(tag.get("name"), "referrer") {
				changed = "no-referrer"
			}
			if name == "meta" && strings.EqualFold(strings.TrimSpace(tag.get("http-equiv")), "refresh") {
				var err error
				changed, err = u.refresh(value)
				keep = err == nil // else the page stays where it is
			}
		}
		if keep && changed == value {
			continue
		}
		out = append(out, tag.raw[done:a.start]...)
		done = a.end
		if keep {
			out = append(out, tag.raw[a.start:a.start+len(a.name)]...)
			out = append(out, `="`+html.EscapeString(changed)+`"`...)
		}
	}
	return append(out, tag.raw[done:]...)
}
