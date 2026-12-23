package mailer

import (
	"strings"
	"testing"
	"time"
)

func TestPlainTextFromHTML(t *testing.T) {
	for _, test := range []struct{ name, html, want string }{
		{"paragraphs and breaks", "<p><strong>fett</strong> und\n<em>kursiv</em></p>\n<p>eins<br>zwei<br />\n</p><p><br></p><p>drei</p>",
			"fett und kursiv\n\neins\nzwei\n\ndrei"},
		{"lists", "<ul>\n<li>a</li>\n<li><p>b</p>\n<ol>\n<li>c</li>\n<li>d</li></ol></li></ul><ol start=\"3\"><li>e</li></ol>",
			"- a\n- b\n  1. c\n  2. d\n\n3. e"},
		{"quoted reply", "<p>Ja.</p><blockquote><p>Am Montag schrieb Ana:</p><p>Kommst du?<br>Gruss</p><blockquote><p>alt</p></blockquote></blockquote><p>Ende</p>",
			"Ja.\n\n> Am Montag schrieb Ana:\n>\n> Kommst du?\n> Gruss\n>\n> > alt\n\nEnde"},
		{"links", `<p><a href="https://example.test/a">hier</a>, <a href="https://example.test/">https://example.test</a>, <a href="mailto:a@example.test">a@example.test</a>, <a href="#top">oben</a></p>`,
			"hier (https://example.test/a), https://example.test, a@example.test, oben"},
		{"images", `<p><img src="cid:s" alt="Katze"> <img src="cid:t"><a href="https://example.test"><img alt="Logo"></a></p>`,
			"[Katze] [Logo] (https://example.test)"},
		{"forward header and signature", "<p>---------- Weitergeleitete Nachricht ----------<br>Von: Ana &lt;ana@example.test&gt;<br>Betreff: A &amp; B</p><p>-- <br>Andi</p>",
			"---------- Weitergeleitete Nachricht ----------\nVon: Ana <ana@example.test>\nBetreff: A & B\n\n-- \nAndi"},
		{"heading, table, code, rule", "<h2>Titel</h2><table><tr><th>a</th><th>b</th></tr><tr><td>1</td><td>2</td></tr></table><pre><code>x  =  1\n\n  y\n</code></pre><hr><div>z</div>",
			"Titel\n\na | b\n1 | 2\n\nx  =  1\n\n  y\n\n---\n\nz"},
		{"wide unicode", "<p>日本語　テキスト 👩‍👩‍👧 a&nbsp;b</p>", "日本語　テキスト 👩‍👩‍👧 a b"},
		{"hidden content", "<style>p{}</style><p>sichtbar</p><script>x()</script><!-- c -->", "sichtbar"},
	} {
		if got, ok := plainTextFromHTML(test.html); !ok || got != test.want {
			t.Errorf("%s: ok %v\n got %q\nwant %q", test.name, ok, got, test.want)
		}
	}
	deep := strings.Repeat("<div>", 400) + "x" + strings.Repeat("</div>", 400)
	quoted := strings.Repeat("<blockquote>", 60) + strings.Repeat("a<br>", 300000)
	for name, input := range map[string]string{"nesting": deep, "output": quoted, "input": strings.Repeat("a", maxMailHTMLBytes+1)} {
		if got, ok := plainTextFromHTML(input); ok {
			t.Errorf("%s bound was not applied: %d bytes", name, len(got))
		}
	}
}

func readBuiltText(t *testing.T, draft Draft) string {
	t.Helper()
	draft.To = []string{"to@example.test"}
	raw, err := BuildMIME("owner@example.test", draft, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	_, _, _, _, text, _, _, _, err := ParseMIME(raw, 1<<20)
	if err != nil {
		t.Fatal(err)
	}
	return strings.ReplaceAll(text, "\r\n", "\n")
}

func TestBuildMIMEDerivesTheTextPartFromHTML(t *testing.T) {
	draft := Draft{Text: "**fett**\\\nweiter\n\n<br />", HTML: "<p><strong>fett</strong><br>weiter</p>\n<br />"}
	if got := readBuiltText(t, draft); got != "fett\nweiter" {
		t.Fatalf("text part = %q", got)
	}
	draft.KeepText = true
	if got := readBuiltText(t, draft); got != draft.Text {
		t.Fatalf("a caller's own text part was replaced: %q", got)
	}
}

func TestBuildMIMEKeepsTextWithoutHTML(t *testing.T) {
	source := "**bleibt** wie es ist \\\n-- \n<br />"
	for _, draft := range []Draft{{Text: source}, {Text: source, Attachments: []Attachment{{Filename: "a.txt", Data: []byte("a")}}}} {
		if got := readBuiltText(t, draft); got != source {
			t.Fatalf("text part = %q", got)
		}
	}
}
