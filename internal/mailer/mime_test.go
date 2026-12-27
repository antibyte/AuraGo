package mailer

import (
	"bytes"
	"fmt"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestBuildMIMEAlternativesAttachmentsAndSafeHeaders(t *testing.T) {
	draft := Draft{ID: "draft-fixture", To: []string{"to@example.test"}, CC: []string{"cc@example.test"}, BCC: []string{"hidden@example.test"},
		Subject: "hello\r\nBcc: attacker@example.test", Text: "plain body", KeepText: true, HTML: `<p>safe</p><script>alert(1)</script>`,
		InReplyTo: "<parent@example.test>", References: []string{"<root@example.test>", "<parent@example.test>"},
		Attachments: []Attachment{{Filename: "note.txt", ContentType: "text/plain", Data: []byte("attachment bytes")}}}
	raw, err := BuildMIME("owner@example.test", draft, time.Date(2026, 10, 16, 12, 0, 0, 0, time.UTC))
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(raw, []byte("\r\nBcc:")) || bytes.Contains(raw, []byte("hidden@example.test")) || bytes.Contains(raw, []byte("\r\nBcc: attacker@example.test")) {
		t.Fatal("SMTP MIME exposed Bcc or accepted a subject header injection")
	}
	id, inReplyTo, refs, err := ParseThreadHeaders(raw)
	if err != nil || id == "" || inReplyTo != "parent@example.test" || len(refs) != 2 || refs[0] != "root@example.test" || refs[1] != "parent@example.test" {
		t.Fatalf("thread headers were not preserved safely: %q %q %#v %v", id, inReplyTo, refs, err)
	}
	subject, _, to, cc, text, html, attachments, htmlSkipped, err := ParseMIME(raw, 1<<20)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(subject, "hello") || !strings.Contains(subject, "Bcc: attacker@example.test") || len(to) != 1 || len(cc) != 1 || text != "plain body" || !strings.Contains(html, "safe") || strings.Contains(html, "script") {
		t.Fatalf("MIME alternatives or sanitized headers incorrect: subject=%q to=%v cc=%v text=%q html=%q", subject, to, cc, text, html)
	}
	if htmlSkipped {
		t.Fatal("safe HTML was reported as skipped")
	}
	if len(attachments) != 1 || !bytes.Equal(attachments[0].Data, []byte("attachment bytes")) || attachments[0].Filename != "note.txt" {
		t.Fatalf("attachment round trip failed: %#v", attachments)
	}
	gmailRaw, err := buildGmailMIME("owner@example.test", draft, time.Now())
	if err != nil || !bytes.Contains(gmailRaw, []byte("hidden@example.test")) {
		t.Fatalf("Gmail API raw message omitted Bcc recipient: err=%v", err)
	}
}

func TestMIMEFilenameRoundTripAndEncodedBudget(t *testing.T) {
	const name = "Prüfung – 日本語.txt"
	d := Draft{To: []string{"to@example.test"}, Attachments: []Attachment{{Filename: name, Data: []byte("fixture"), ContentType: "text/plain"}}}
	raw, err := BuildMIME("from@example.test", d, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	_, _, _, _, _, _, files, _, err := ParseMIME(raw, 1<<20)
	if err != nil || len(files) != 1 || files[0].Filename != name {
		t.Fatal("international filename", files, err)
	}
	d.Attachments[0].Size = maxOutgoingAttachmentBytes
	if encodedMessageSize(d) <= maxOutgoingMessageBytes {
		t.Fatal("missing Base64 overhead")
	}
}

func TestParseMIMECharsetAndBounds(t *testing.T) {
	raw := []byte("From: sender@example.test\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=iso-8859-1\r\nContent-Transfer-Encoding: 8bit\r\n\r\ncaf\xe9")
	_, _, _, _, text, _, _, _, err := ParseMIME(raw, 1024)
	if err != nil || text != "café" {
		t.Fatalf("legacy charset was not decoded: text=%q err=%v", text, err)
	}
	if _, _, _, _, _, _, _, _, err = ParseMIME(bytes.Repeat([]byte("x"), 128), 64); err == nil {
		t.Fatal("oversized raw MIME message was accepted")
	}
}

func TestParseMIMELimitsPartCount(t *testing.T) {
	var raw bytes.Buffer
	fmt.Fprint(&raw, "From: sender@example.test\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=fixture\r\n\r\n")
	for i := 0; i < 513; i++ {
		fmt.Fprintf(&raw, "--fixture\r\nContent-Type: text/plain\r\n\r\npart-%d\r\n", i)
	}
	fmt.Fprint(&raw, "--fixture--\r\n")
	if _, _, _, _, _, _, _, _, err := ParseMIME(raw.Bytes(), 1<<20); err == nil || !strings.Contains(err.Error(), "too many parts") {
		t.Fatalf("MIME part count was not bounded: %v", err)
	}
}

func TestParsedPOP3BodyDoesNotStoreRawAsText(t *testing.T) {
	var raw bytes.Buffer
	fmt.Fprint(&raw, "From: sender@example.test\r\nTo: reader@example.test\r\nSubject: broken\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=fixture\r\n\r\n")
	for i := 0; i < 513; i++ {
		fmt.Fprintf(&raw, "--fixture\r\nContent-Type: text/plain\r\n\r\npart-%d\r\n", i)
	}
	fmt.Fprint(&raw, "--fixture--\r\n")
	subject, from, _, _, text, html, attachments, htmlSkipped, readError := parsedPOP3Body(raw.Bytes())
	if readError != "message_unparsed" || htmlSkipped || text != "" || html != "" || attachments != nil || subject != "broken" || from != "sender@example.test" {
		t.Fatalf("unparsed POP3 body = subject=%q from=%q text=%q html=%q skipped=%v attachments=%v error=%q", subject, from, text, html, htmlSkipped, attachments, readError)
	}
	if strings.Contains(text, "part-0") || strings.Contains(string(raw.Bytes()), text) && text != "" {
		t.Fatal("raw RFC822 was stored as the message text")
	}
}

func TestParseMIMEKeepsLaterPartsWhenHTMLIsSkipped(t *testing.T) {
	var nested strings.Builder
	for i := 0; i < 80; i++ {
		nested.WriteString("<div>")
	}
	nested.WriteString("hidden")
	for i := 0; i < 80; i++ {
		nested.WriteString("</div>")
	}
	raw := []byte("From: sender@example.test\r\nTo: reader@example.test\r\nSubject: mixed\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=bound\r\n\r\n" +
		"--bound\r\nContent-Type: text/html; charset=utf-8\r\n\r\n" + nested.String() + "\r\n" +
		"--bound\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nplain stays\r\n" +
		"--bound\r\nContent-Type: application/octet-stream\r\nContent-Disposition: attachment; filename=\"note.txt\"\r\n\r\nfile-bytes\r\n" +
		"--bound--\r\n")
	_, _, _, _, text, html, attachments, htmlSkipped, err := ParseMIME(raw, 1<<20)
	if err != nil {
		t.Fatal(err)
	}
	if !htmlSkipped || html != "" || text != "plain stays" || len(attachments) != 1 || string(attachments[0].Data) != "file-bytes" {
		t.Fatalf("skipped HTML hid later parts: skipped=%v html=%q text=%q attachments=%#v", htmlSkipped, html, text, attachments)
	}
}

func TestParseMIMEKeepsAcceptedHTMLWhenALaterPartIsSkipped(t *testing.T) {
	_, _, _, _, text, html, _, htmlSkipped, err := ParseMIME(mixedHTMLFixture(true), 1<<20)
	if err != nil {
		t.Fatal(err)
	}
	if htmlSkipped || !strings.Contains(html, "shown") || strings.Contains(html, "hidden") || text != "plain stays" {
		t.Fatalf("later HTML failure cleared the message: skipped=%v html=%q text=%q", htmlSkipped, html, text)
	}
}

func TestParseMIMEUsesLaterHTMLWhenTheFirstPartIsSkipped(t *testing.T) {
	_, _, _, _, text, html, _, htmlSkipped, err := ParseMIME(mixedHTMLFixture(false), 1<<20)
	if err != nil {
		t.Fatal(err)
	}
	if htmlSkipped || !strings.Contains(html, "shown") || strings.Contains(html, "hidden") || text != "plain stays" {
		t.Fatalf("later HTML stayed hidden: skipped=%v html=%q text=%q", htmlSkipped, html, text)
	}
}

func mixedHTMLFixture(goodFirst bool) []byte {
	var nested strings.Builder
	for i := 0; i < 80; i++ {
		nested.WriteString("<div>")
	}
	nested.WriteString("hidden")
	for i := 0; i < 80; i++ {
		nested.WriteString("</div>")
	}
	first, second := "<p>shown</p>", nested.String()
	if !goodFirst {
		first, second = second, "<p>shown</p>"
	}
	return []byte("From: sender@example.test\r\nTo: reader@example.test\r\nSubject: mixed\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=bound\r\n\r\n" +
		"--bound\r\nContent-Type: text/html; charset=utf-8\r\n\r\n" + first + "\r\n" +
		"--bound\r\nContent-Type: text/html; charset=utf-8\r\n\r\n" + second + "\r\n" +
		"--bound\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nplain stays\r\n" +
		"--bound--\r\n")
}

func TestParseReplyToExtractsOnlyMailboxAddresses(t *testing.T) {
	raw := []byte("From: sender@example.test\r\nReply-To: Support Team <support@example.test>, Escalations <ops@example.test>\r\nSubject: help\r\n\r\nbody\r\n")
	got := ParseReplyTo(raw)
	want := []string{"support@example.test", "ops@example.test"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("ParseReplyTo() = %#v, want %#v", got, want)
	}
}
