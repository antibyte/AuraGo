package unkernel

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"strings"
	"testing"
)

func hashSource(script string) string {
	sum := sha256.Sum256([]byte(script))
	return "'sha256-" + base64.StdEncoding.EncodeToString(sum[:]) + "'"
}

func TestInlineScriptSourcesFollowTheHTMLParser(t *testing.T) {
	lf := []byte("<script>a()\nb()</script><script src=\"/x.js\"></script><script data-src=\"y\">c()</script>" +
		"<button onclick=\"location.reload()\">R</button><a onmouseover='go(&quot;x&quot;)'>x</a>")
	crlf := bytes.ReplaceAll(lf, []byte("\n"), []byte("\r\n"))
	want := []string{hashSource("a()\nb()"), hashSource("c()"), "'unsafe-hashes'", hashSource("location.reload()"), hashSource(`go("x")`)}
	for name, html := range map[string][]byte{"LF": lf, "CRLF": crlf} {
		if got := InlineScriptSources(html); strings.Join(got, " ") != strings.Join(want, " ") {
			t.Errorf("%s: sources = %v, want %v", name, got, want)
		}
	}
	if got := InlineScriptSources([]byte("<p>no code</p>")); len(got) != 0 {
		t.Errorf("plain markup: sources = %v", got)
	}
	if strings.Contains(Policy(nil), "sha256") || !strings.Contains(Policy(want[:1]), "script-src 'self' 'wasm-unsafe-eval' "+want[0]+";") {
		t.Errorf("Policy = %q", Policy(want[:1]))
	}
}
