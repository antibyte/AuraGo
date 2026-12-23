package server

import (
	"net/http"
	"net/netip"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"golang.org/x/net/idna"
)

// Where an answer sends the browser. AuraGo has opened the page, so the browser takes a
// redirect of the server for one of AuraGo and adds the login when it leads there. What a
// server names is therefore resolved as the browser would do it, the result decides, and
// the browser gets that result instead of the text.

// codeStudioPortAddress is an http or https address, taken apart by the rules of
// url.spec.whatwg.org. net/url reads "/\host", "https:host" and "%2e%2e" differently.
type codeStudioPortAddress struct {
	scheme, login, host, port string // port is empty for that of the scheme
	path, query, fragment     string // with "/", "?" and "#"
	other                     string // an address of another scheme as it is
}

var (
	codeStudioPortScheme = regexp.MustCompile(`^[a-zA-Z][a-zA-Z0-9+.-]*$`)
	codeStudioPortBreaks = strings.NewReplacer("\t", "", "\n", "", "\r", "") // a browser reads over them
)

// resolve returns what text means on the page base. It is false for what no browser follows.
func (base codeStudioPortAddress) resolve(text string) (codeStudioPortAddress, bool) {
	text = strings.TrimFunc(text, func(r rune) bool { return r <= ' ' })
	text = codeStudioPortBreaks.Replace(text)
	head, fragment, hasFragment := strings.Cut(text, "#")
	head, query, hasQuery := strings.Cut(head, "?")
	a := base
	a.fragment = ""
	if scheme, rest, ok := strings.Cut(head, ":"); ok && codeStudioPortScheme.MatchString(scheme) {
		switch scheme = strings.ToLower(scheme); scheme {
		case base.scheme: // "https:x" is relative on a page of https
		case "http", "https": // elsewhere, slashes are optional
			a = codeStudioPortAddress{scheme: scheme}
			rest = "//" + rest
		default:
			return codeStudioPortAddress{other: text}, true
		}
		head = rest
	}
	head = strings.ReplaceAll(head, `\`, "/")
	switch {
	case strings.HasPrefix(head, "//"):
		authority, path, _ := strings.Cut(strings.TrimLeft(head, "/"), "/")
		if !a.setAuthority(authority) {
			return codeStudioPortAddress{}, false
		}
		a.path, a.query = codeStudioPortCleanPath("/", path), ""
	case strings.HasPrefix(head, "/"):
		a.path, a.query = codeStudioPortCleanPath("/", head[1:]), ""
	case head != "":
		a.path, a.query = codeStudioPortCleanPath(a.path, head), ""
	}
	if hasQuery {
		a.query = "?" + codeStudioPortEscape(query)
	}
	if hasFragment {
		a.fragment = "#" + codeStudioPortEscape(fragment)
	}
	return a, true
}

func (a codeStudioPortAddress) String() string {
	if a.other != "" {
		return a.other
	}
	text := a.scheme + "://"
	if a.login != "" {
		text += a.login + "@"
	}
	text += a.host
	if a.port != "" {
		text += ":" + a.port
	}
	return text + a.path + a.query + a.fragment
}

func (a *codeStudioPortAddress) setAuthority(authority string) bool {
	a.login, a.port = "", ""
	if at := strings.LastIndexByte(authority, '@'); at >= 0 {
		a.login = codeStudioPortEscape(strings.ReplaceAll(authority[:at], "@", "%40"))
		authority = authority[at+1:]
	}
	if at := strings.LastIndexByte(authority, ':'); at > strings.LastIndexByte(authority, ']') {
		digits := strings.TrimLeft(authority[at+1:], "0")
		number, err := strconv.ParseUint("0"+digits, 10, 16)
		if err != nil {
			return false
		}
		if authority[at+1:] != "" && !(number == 80 && a.scheme == "http") && !(number == 443 && a.scheme == "https") {
			a.port = strconv.FormatUint(number, 10)
		}
		authority = authority[:at]
	}
	var ok bool
	a.host, ok = codeStudioPortHostName(authority)
	return ok
}

var codeStudioPortNames = idna.New(idna.MapForLookup(), idna.Transitional(false), idna.StrictDomainName(false), idna.CheckHyphens(false),
	idna.CheckJoiners(true), idna.BidiRule(), idna.VerifyDNSLength(false))

// codeStudioPortHostName returns the one spelling a browser uses for a host: "127.1" and
// "0x7f000001" are 127.0.0.1.
func codeStudioPortHostName(text string) (string, bool) {
	if inside, bracket := strings.CutPrefix(text, "["); bracket {
		inside, closed := strings.CutSuffix(inside, "]")
		ip, err := netip.ParseAddr(inside)
		if !closed || err != nil || !ip.Is6() || ip.Zone() != "" {
			return "", false
		}
		return "[" + ip.String() + "]", true
	}
	name, err := url.PathUnescape(text)
	if err != nil || len(name) > 1024 { // DNS ends at 253
		return "", false
	}
	if strings.ContainsFunc(name, func(r rune) bool { return r >= 0x80 }) || strings.Contains(strings.ToLower(name), "xn--") {
		if name, err = codeStudioPortNames.ToASCII(name); err != nil {
			return "", false
		}
	}
	name = strings.ToLower(name)
	if name == "" || strings.ContainsFunc(name, func(r rune) bool { return r <= ' ' || r >= 0x7f || strings.ContainsRune(`#/:<>?@[\]^|%`, r) }) {
		return "", false
	}
	parts := strings.Split(strings.TrimSuffix(name, "."), ".")
	last := parts[len(parts)-1]
	if _, valid := codeStudioPortNumber(last); !valid && (last == "" || strings.Trim(last, "0123456789") != "") {
		return name, true
	}
	if len(parts) > 4 {
		return "", false
	}
	var ip uint64
	for i, part := range parts {
		number, valid := codeStudioPortNumber(part)
		bits := 8
		if i == len(parts)-1 {
			bits = 8 * (5 - len(parts)) // the last one fills what is left
		}
		if !valid || number >= 1<<bits {
			return "", false
		}
		ip = ip<<bits | number
	}
	return netip.AddrFrom4([4]byte{byte(ip >> 24), byte(ip >> 16), byte(ip >> 8), byte(ip)}).String(), true
}

// codeStudioPortNumber reads one part of an IPv4 address: decimal, 0x hexadecimal or 0 octal.
func codeStudioPortNumber(text string) (uint64, bool) {
	base := 10
	switch {
	case text == "0x":
		return 0, true
	case strings.HasPrefix(text, "0x"):
		text, base = text[2:], 16
	case len(text) > 1 && text[0] == '0':
		base = 8
	}
	number, err := strconv.ParseUint(text, base, 64)
	return number, err == nil
}

// codeStudioPortCleanPath puts path in the place of the last segment of base.
func codeStudioPortCleanPath(base, path string) string {
	segments := strings.Split(strings.TrimPrefix(base, "/"), "/")
	segments = segments[:len(segments)-1]
	added := strings.Split(path, "/")
	for i, segment := range added {
		dots := segment
		if len(dots) <= 6 {
			dots = strings.ReplaceAll(strings.ToLower(dots), "%2e", ".")
		}
		if dots != "." && dots != ".." {
			segments = append(segments, codeStudioPortEscape(segment))
			continue
		}
		if dots == ".." && len(segments) > 0 {
			segments = segments[:len(segments)-1]
		}
		if i == len(added)-1 {
			segments = append(segments, "")
		}
	}
	return "/" + strings.Join(segments, "/")
}

// codeStudioPortEscape escapes what could end an address in a header. The browser does the
// rest, and what is not ASCII depends on the page.
func codeStudioPortEscape(text string) string {
	unsafe := func(c byte) bool { return c <= ' ' || c == 0x7f || c == '"' || c == '<' || c == '>' }
	count := 0
	for i := range len(text) {
		if unsafe(text[i]) {
			count++
		}
	}
	if count == 0 {
		return text
	}
	const digits = "0123456789ABCDEF"
	escaped := make([]byte, 0, len(text)+2*count)
	for i := range len(text) {
		if c := text[i]; unsafe(c) {
			escaped = append(escaped, '%', digits[c>>4], digits[c&15])
		} else {
			escaped = append(escaped, c)
		}
	}
	return string(escaped)
}

// ---- what may be followed ----

var (
	errCodeStudioPortRedirect = &codeStudioRemoteError{Status: http.StatusForbidden, Code: "port_redirect_blocked",
		Message: "The server wanted to send this page to AuraGo or to another port of its host. The browser would have added your login, so the redirect was stopped."}
	errCodeStudioPortAddress = &codeStudioRemoteError{Status: http.StatusBadGateway, Code: "port_redirect_invalid",
		Message: "The server wanted to send this page to an address that no browser understands."}
)

// follow returns the address for a browser that the server sends to raw. An address of the
// server is one of its page. One of AuraGo is below the prefix in path mode, and refused
// where the page has a host of its own.
func (u codeStudioPortURLs) follow(raw string) (string, error) {
	to, ok := u.base.resolve(raw)
	if !ok {
		return "", errCodeStudioPortAddress
	}
	rest := to.path + to.query + to.fragment
	switch {
	case to.other != "":
		return to.other, nil
	case u.server(to):
	case !u.aurago(to.host):
		return to.String(), nil
	case u.prefix == "" || to.port != u.home.port || to.scheme != u.home.scheme:
		return "", errCodeStudioPortRedirect
	}
	if u.prefix != "" && (to.path == u.prefix || strings.HasPrefix(to.path, u.prefix+"/")) {
		return rest, nil
	}
	return u.prefix + u.origin + rest, nil
}

// server reports whether a is an address by which the server knows itself.
func (u codeStudioPortURLs) server(a codeStudioPortAddress) bool {
	return slices.Contains([]string{"localhost", "127.0.0.1", "[::1]", "0.0.0.0"}, a.host) &&
		(a.port == strconv.Itoa(u.port) || (a.port == "" && (u.port == 80 || u.port == 443)))
}

// aurago reports whether the browser would add a cookie of AuraGo to a request to host.
func (u codeStudioPortURLs) aurago(host string) bool {
	host = strings.TrimSuffix(host, ".")
	return slices.Contains(u.names, host) || (u.local && codeStudioPortThisMachine(host))
}

// codeStudioPortThisMachine reports whether host leads to the computer of the browser.
func codeStudioPortThisMachine(host string) bool {
	ip, err := netip.ParseAddr(strings.Trim(host, "[]"))
	return host == "localhost" || (err == nil && (ip.Unmap().IsLoopback() || ip.Unmap().IsUnspecified()))
}

// refresh translates the value of a Refresh header or of its meta element: "5; url=/next".
func (u codeStudioPortURLs) refresh(value string) (string, error) {
	const space = " \t\n\f\r"
	rest := strings.TrimLeft(value, space)
	delay := rest[:len(rest)-len(strings.TrimLeft(rest, "0123456789."))]
	rest = rest[len(delay):]
	if delay == "" || (rest != "" && !strings.ContainsRune(space+";,", rune(rest[0]))) {
		return "", errCodeStudioPortAddress
	}
	rest = strings.TrimLeft(rest, space)
	if rest != "" && (rest[0] == ';' || rest[0] == ',') {
		rest = strings.TrimLeft(rest[1:], space)
	}
	if rest == "" {
		return delay, nil // the page itself
	}
	if len(rest) > 3 && strings.EqualFold(rest[:3], "url") {
		if named, ok := strings.CutPrefix(strings.TrimLeft(rest[3:], space), "="); ok {
			rest = strings.TrimLeft(named, space)
		}
	}
	if rest != "" && (rest[0] == '"' || rest[0] == '\'') {
		rest, _, _ = strings.Cut(rest[1:], rest[:1])
	}
	to, err := u.follow(rest)
	if err != nil {
		return "", err
	}
	return delay + "; url=" + to, nil
}
