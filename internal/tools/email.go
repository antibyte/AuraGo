package tools

import (
	"bufio"
	"context"
	"crypto/tls"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"mime"
	"mime/multipart"
	"mime/quotedprintable"
	"net"
	"net/smtp"
	"net/textproto"
	"regexp"
	"strings"
	"time"
)

// ── Data Types ──────────────────────────────────────────────────────────────

// EmailMessage represents a single email returned by IMAP fetch.
type EmailMessage struct {
	UID     uint32 `json:"uid"`
	From    string `json:"from"`
	To      string `json:"to"`
	Subject string `json:"subject"`
	Date    string `json:"date"`
	Body    string `json:"body"`
	Snippet string `json:"snippet,omitempty"`
	// Watcher metadata only. Never copy MIME names, attachment content or paths to a flow.
	attachmentsKnown bool
	attachmentCount  int
	attachmentBytes  int64
}

// EmailResult is the structured JSON returned to the LLM.
type EmailResult struct {
	Status  string      `json:"status"`
	Message string      `json:"message,omitempty"`
	Data    interface{} `json:"data,omitempty"`
	Count   int         `json:"count,omitempty"`
}

func EncodeEmailResult(r EmailResult) string {
	b, _ := json.Marshal(r)
	return string(b)
}

// FetchEmails connects to IMAP, fetches the N most recent emails from the given folder.
func FetchEmails(host string, port int, username, password, folder string, count int, logger *slog.Logger) ([]EmailMessage, error) {
	return FetchEmailsWithTransport(context.Background(), host, port, username, password, "tls", folder, count, logger)
}

// FetchEmailsByUID connects to IMAP and fetches specific emails by their UIDs.
// This is used by the EmailWatcher to fetch exactly the newly detected messages
// instead of relying on sequence-number ranges which may return wrong emails.
func FetchEmailsByUID(host string, port int, username, password, folder string, uids []uint32, logger *slog.Logger) ([]EmailMessage, error) {
	return fetchEmailsByUIDContext(context.Background(), host, port, username, password, folder, uids, logger)
}

func fetchEmailsByUIDContext(parent context.Context, host string, port int, username, password, folder string, uids []uint32, logger *slog.Logger) ([]EmailMessage, error) {
	return fetchEmailsByUIDTransportContext(parent, host, port, username, password, "tls", folder, uids, logger)
}

// SearchUnseenUIDs returns UIDs of unseen messages in the given folder.
func SearchUnseenUIDs(host string, port int, username, password, folder string) ([]uint32, error) {
	return searchUnseenUIDsContext(context.Background(), host, port, username, password, folder)
}

func searchUnseenUIDsContext(parent context.Context, host string, port int, username, password, folder string) ([]uint32, error) {
	return searchUnseenUIDsTransportContext(parent, host, port, username, password, "tls", folder)
}

var reExcessiveNewlines = regexp.MustCompile(`\n{3,}`)

func parseHeaders(msg *EmailMessage, raw string) {
	reader := textproto.NewReader(bufio.NewReader(strings.NewReader(raw)))
	headers, err := reader.ReadMIMEHeader()
	if err != nil && len(headers) == 0 {
		return
	}
	msg.From = decodeHeader(headers.Get("From"))
	msg.To = decodeHeader(headers.Get("To"))
	msg.Subject = decodeHeader(headers.Get("Subject"))
	msg.Date = headers.Get("Date")
}

func decodeHeader(s string) string {
	dec := new(mime.WordDecoder)
	decoded, err := dec.DecodeHeader(s)
	if err != nil {
		return s
	}
	return decoded
}

func decodeBodyText(raw string) string {
	// Try quoted-printable first (common in emails)
	qpReader := quotedprintable.NewReader(strings.NewReader(raw))
	decoded, err := io.ReadAll(qpReader)
	if err == nil && len(decoded) > 0 {
		text := string(decoded)
		if !isGarbage(text) {
			return cleanEmailBody(text)
		}
	}

	// Try base64
	b64, err := base64.StdEncoding.DecodeString(strings.TrimSpace(raw))
	if err == nil && len(b64) > 0 && !isGarbage(string(b64)) {
		return cleanEmailBody(string(b64))
	}

	return cleanEmailBody(raw)
}

func isGarbage(s string) bool {
	nonPrintable := 0
	for _, r := range s {
		if r < 32 && r != '\n' && r != '\r' && r != '\t' {
			nonPrintable++
		}
	}
	return len(s) > 0 && float64(nonPrintable)/float64(len(s)) > 0.3
}

func cleanEmailBody(s string) string {
	// Strip HTML tags if present
	s = reTag.ReplaceAllString(s, "")
	// Collapse excessive whitespace
	s = reExcessiveNewlines.ReplaceAllString(s, "\n\n")
	return strings.TrimSpace(s)
}

func truncateSnippet(s string, maxLen int) string {
	s = strings.ReplaceAll(s, "\n", " ")
	if len(s) <= maxLen {
		return s
	}
	return truncateUTF8Safe(s, maxLen) + "..."
}

// TestIMAPConnection verifies IMAP login credentials without fetching mail.
func TestIMAPConnection(host string, port int, username, password string) error {
	return TestIMAPConnectionWithTLS(context.Background(), host, port, username, password, "tls")
}

// TestSMTPAuth verifies SMTP credentials without sending mail.
func TestSMTPAuth(host string, port int, username, password string) error {
	if strings.TrimSpace(host) == "" {
		return fmt.Errorf("SMTP host is required")
	}
	if port <= 0 {
		port = 587
	}

	addr := net.JoinHostPort(host, fmt.Sprintf("%d", port))
	if port == 465 {
		tlsConn, err := tls.DialWithDialer(
			&net.Dialer{Timeout: 15 * time.Second},
			"tcp", addr,
			&tls.Config{ServerName: host},
		)
		if err != nil {
			return fmt.Errorf("SMTPS TLS dial failed: %w", err)
		}
		client, err := smtp.NewClient(tlsConn, host)
		if err != nil {
			tlsConn.Close()
			return fmt.Errorf("SMTPS client creation failed: %w", err)
		}
		defer client.Close()
		auth := smtp.PlainAuth("", username, password, host)
		if err := client.Auth(auth); err != nil {
			return fmt.Errorf("SMTPS auth failed: %w", err)
		}
		return nil
	}

	conn, err := net.DialTimeout("tcp", addr, 15*time.Second)
	if err != nil {
		return fmt.Errorf("SMTP connection failed: %w", err)
	}
	client, err := smtp.NewClient(conn, host)
	if err != nil {
		conn.Close()
		return fmt.Errorf("SMTP client creation failed: %w", err)
	}
	defer client.Close()

	if ok, _ := client.Extension("STARTTLS"); ok {
		if err := client.StartTLS(&tls.Config{ServerName: host}); err != nil {
			return fmt.Errorf("STARTTLS failed: %w", err)
		}
	} else {
		return fmt.Errorf("SMTP server %s does not support STARTTLS (use port 465 with TLS instead)", host)
	}

	auth := smtp.PlainAuth("", username, password, host)
	if err := client.Auth(auth); err != nil {
		return fmt.Errorf("SMTP auth failed: %w", err)
	}
	return nil
}

// ── SMTP Send ───────────────────────────────────────────────────────────────

// SendEmail sends an email via SMTP with STARTTLS.
func SendEmail(smtpHost string, smtpPort int, username, password, from, to, subject, body string, logger *slog.Logger) error {
	if from == "" {
		from = username
	}
	if _, err := checkEmailEnvelope(from, to); err != nil {
		return err
	}
	msg := buildEmailMessage(from, to, subject, body, time.Now(), nil, "")
	if err := deliverSMTP(smtpHost, smtpPort, username, password, from, to, msg, false); err != nil {
		return err
	}
	logger.Info("[Email] Message sent", "from", from, "to", truncateStr(to, smtpMaxEchoRunes), "subject", truncateStr(subject, smtpMaxEchoRunes))
	return nil
}

// ── SMTP via TLS (port 465) ─────────────────────────────────────────────────

// SendEmailTLS sends an email via direct TLS (port 465, implicit TLS).
func SendEmailTLS(smtpHost string, smtpPort int, username, password, from, to, subject, body string, logger *slog.Logger) error {
	if from == "" {
		from = username
	}
	if _, err := checkEmailEnvelope(from, to); err != nil {
		return err
	}
	msg := buildEmailMessage(from, to, subject, body, time.Now(), nil, "")
	if err := deliverSMTP(smtpHost, smtpPort, username, password, from, to, msg, true); err != nil {
		return err
	}
	logger.Info("[Email] Message sent via TLS", "from", from, "to", truncateStr(to, smtpMaxEchoRunes), "subject", truncateStr(subject, smtpMaxEchoRunes))
	return nil
}

// buildEmailMessage renders an RFC 5322 message. Without attachments it is the plain
// text/plain message AuraGo always sent; with attachments it is multipart/mixed.
//
// The body goes through normalizeEmailLineEndings, so a bare CR or LF in it becomes CRLF.
// That changes the bytes on the wire only for a body with a bare CR (the SMTP data writer
// already turned a bare LF into CRLF); every other message is the one AuraGo always sent.
// The builder is sized up front, so a message with attachments is allocated once.
func buildEmailMessage(from, to, subject, body string, now time.Time, attachments []EmailAttachment, boundary string) string {
	body = normalizeEmailLineEndings(body)
	headers := make([][2]string, len(attachments))
	size := len(from) + len(to) + base64.StdEncoding.EncodedLen(len(subject)) + len(body) + 3*len(boundary) + 512
	for i, a := range attachments {
		contentType, disposition := emailAttachmentHeaders(a)
		headers[i] = [2]string{contentType, disposition}
		size += len(boundary) + len(contentType) + len(disposition) + 128 + base64LinesLen(len(a.Data))
	}
	var msg strings.Builder
	msg.Grow(size)
	msg.WriteString(fmt.Sprintf("From: %s\r\n", from))
	msg.WriteString(fmt.Sprintf("To: %s\r\n", to))
	msg.WriteString(fmt.Sprintf("Subject: =?UTF-8?B?%s?=\r\n", base64.StdEncoding.EncodeToString([]byte(subject))))
	msg.WriteString(fmt.Sprintf("Date: %s\r\n", now.Format(time.RFC1123Z)))
	msg.WriteString("MIME-Version: 1.0\r\n")
	if len(attachments) == 0 {
		msg.WriteString("Content-Type: text/plain; charset=UTF-8\r\n")
		msg.WriteString("Content-Transfer-Encoding: 8bit\r\n")
		msg.WriteString("\r\n")
		msg.WriteString(body)
		return msg.String()
	}
	msg.WriteString("Content-Type: multipart/mixed; boundary=\"" + boundary + "\"\r\n\r\n")
	msg.WriteString("--" + boundary + "\r\n")
	msg.WriteString("Content-Type: text/plain; charset=UTF-8\r\n")
	msg.WriteString("Content-Transfer-Encoding: 8bit\r\n\r\n")
	msg.WriteString(body)
	msg.WriteString("\r\n")
	for i, a := range attachments {
		msg.WriteString("--" + boundary + "\r\n")
		msg.WriteString("Content-Type: " + headers[i][0] + "\r\n")
		msg.WriteString("Content-Disposition: " + headers[i][1] + "\r\n")
		msg.WriteString("Content-Transfer-Encoding: base64\r\n\r\n")
		writeBase64Lines(&msg, a.Data)
	}
	msg.WriteString("--" + boundary + "--\r\n")
	return msg.String()
}

// normalizeEmailLineEndings turns every bare CR and every bare LF of body into CRLF. The SMTP
// data writer turns a bare LF into CRLF itself, but it passes a bare CR on, and it does not
// dot-stuff a line that starts after one: an untrusted body with "\r.\r\n" could end the DATA
// early for a server that also takes a bare CR as line end, and smuggle a second message
// after it. A body without bare line ends is returned as it is.
func normalizeEmailLineEndings(body string) string {
	var b strings.Builder
	start := 0 // body[start:i] has not been copied to b yet
	for i := 0; i < len(body); i++ {
		switch body[i] {
		case '\r':
			if i+1 < len(body) && body[i+1] == '\n' {
				i++
				continue
			}
		case '\n':
			// A LF that follows a CR was skipped above, so this one is bare.
		default:
			continue
		}
		if start == 0 {
			b.Grow(len(body) + 64)
		}
		b.WriteString(body[start:i])
		b.WriteString("\r\n")
		start = i + 1
	}
	if start == 0 {
		return body
	}
	b.WriteString(body[start:])
	return b.String()
}

// smtpRootCAs are the roots deliverSMTP verifies the server certificate against. nil, the
// production value, means the system roots; tests set the certificate of their fake server.
var smtpRootCAs *x509.CertPool

// smtpMaxEchoRunes bounds how much of a recipient or subject an error or log line repeats.
const smtpMaxEchoRunes = 200

// The deadlines of one SMTP session (see smtpSessionTimeout). Variables, so tests can lower
// them.
var (
	smtpSessionBaseTimeout     = 2 * time.Minute
	smtpSessionTimeoutPerChunk = time.Minute
	// smtpFinalReplyTimeout is how long the server may take to accept the message after the
	// final dot: RFC 5321 (4.5.3.2.6) asks clients to wait 10 minutes for that reply.
	smtpFinalReplyTimeout = 10 * time.Minute
	// smtpQuitTimeout bounds QUIT, which comes after the server accepted the message.
	smtpQuitTimeout = 10 * time.Second
)

// smtpSessionTimeoutChunkBytes is the message size that earns one more smtpSessionTimeoutPerChunk.
const smtpSessionTimeoutChunkBytes = 5 << 20

// smtpWriteChunkBytes is the size of the buffer writeSMTPData copies a message through.
const smtpWriteChunkBytes = 32 << 10

// smtpSessionTimeout is how long an SMTP session may take after the dial, from the greeting
// to the end of the message data, for a message of messageBytes: two minutes plus one minute
// for every full 5 MiB. A server that stops answering mid-session then fails the send instead
// of blocking it for ever. A plain message gets two minutes; a message at the attachment
// limit (20 MiB, about 27 MiB in base64) gets seven, which still lets a link of about 65 KB/s
// deliver it.
//
// Two waits follow with their own deadlines: up to smtpFinalReplyTimeout (10 minutes) for
// the server to accept the message after the final dot, then up to smtpQuitTimeout for QUIT.
// Closing a TLS connection sends a close_notify alert with a write deadline of its own, so a
// failing TLS session can return up to 5 seconds after these deadlines.
func smtpSessionTimeout(messageBytes int) time.Duration {
	return smtpSessionBaseTimeout + time.Duration(messageBytes/smtpSessionTimeoutChunkBytes)*smtpSessionTimeoutPerChunk
}

// checkEmailEnvelope refuses a sender or recipient value that would change the message
// headers: buildEmailMessage writes from and to raw into "From:" and "To:", so a CR or LF
// adds header lines or ends the header block, and a NUL is not allowed in a message. A
// recipient list with an empty entry is refused as well. Nothing is stripped: a value
// changed by stripping could reach another address than the caller named. It returns the
// trimmed recipients. The messages never repeat the values.
func checkEmailEnvelope(from, to string) ([]string, error) {
	if strings.ContainsAny(from, "\r\n\x00") {
		return nil, errors.New("the sender address contains a line break or a NUL character")
	}
	if strings.ContainsAny(to, "\r\n\x00") {
		return nil, errors.New("the recipient address contains a line break or a NUL character")
	}
	parts := strings.Split(to, ",")
	recipients := make([]string, 0, len(parts))
	for _, rcpt := range parts {
		rcpt = strings.TrimSpace(rcpt)
		if rcpt == "" {
			return nil, errors.New("the recipient list has an empty entry")
		}
		recipients = append(recipients, rcpt)
	}
	return recipients, nil
}

// CheckEmailRecipients applies the recipient part of checkEmailEnvelope to a recipient list:
// a CR, LF or NUL, or an empty entry, is refused. The senders check it again; callers that
// do work for a message before sending it (reading attachments) use it to refuse such a
// message first. The error never repeats the list.
func CheckEmailRecipients(to string) error {
	_, err := checkEmailEnvelope("", to)
	return err
}

// deliverSMTP sends a rendered message over STARTTLS (implicitTLS=false) or implicit TLS.
// It checks from and to with checkEmailEnvelope before any connection; the senders check
// them before building the message too, and this check keeps every path to the wire
// covered. The session is bounded by smtpSessionTimeout and the waits it describes. Once the
// server has accepted the message, the send counts as done: a failing QUIT no longer turns
// it into an error, which would make a retry send the message twice. The SMTP error texts
// are the ones SendEmail and SendEmailTLS always returned, except that a refused recipient
// is repeated with at most smtpMaxEchoRunes runes.
func deliverSMTP(smtpHost string, smtpPort int, username, password, from, to, message string, implicitTLS bool) error {
	recipients, err := checkEmailEnvelope(from, to)
	if err != nil {
		return err
	}
	addr := net.JoinHostPort(smtpHost, fmt.Sprintf("%d", smtpPort))
	timeout := smtpSessionTimeout(len(message))
	label := "SMTP"
	// conn carries the deadlines. On the STARTTLS path it is the plain connection, and its
	// deadline also bounds the session after STARTTLS: the TLS layer reads and writes
	// through it.
	var conn net.Conn
	var client *smtp.Client
	if implicitTLS {
		label = "SMTPS"
		tlsConn, err := tls.DialWithDialer(&net.Dialer{Timeout: 15 * time.Second}, "tcp", addr, &tls.Config{ServerName: smtpHost, RootCAs: smtpRootCAs})
		if err != nil {
			return fmt.Errorf("SMTPS TLS dial failed: %w", err)
		}
		conn = tlsConn
		_ = conn.SetDeadline(time.Now().Add(timeout))
		c, err := smtp.NewClient(tlsConn, smtpHost)
		if err != nil {
			tlsConn.Close()
			return fmt.Errorf("SMTPS client creation failed: %w", err)
		}
		client = c
	} else {
		plainConn, err := net.DialTimeout("tcp", addr, 15*time.Second)
		if err != nil {
			return fmt.Errorf("SMTP connection failed: %w", err)
		}
		conn = plainConn
		_ = conn.SetDeadline(time.Now().Add(timeout))
		c, err := smtp.NewClient(plainConn, smtpHost)
		if err != nil {
			plainConn.Close()
			return fmt.Errorf("SMTP client creation failed: %w", err)
		}
		client = c
	}
	defer client.Close()
	if !implicitTLS {
		// STARTTLS — required. Credentials must not be sent over unencrypted connections.
		if ok, _ := client.Extension("STARTTLS"); ok {
			if err := client.StartTLS(&tls.Config{ServerName: smtpHost, RootCAs: smtpRootCAs}); err != nil {
				return fmt.Errorf("STARTTLS failed: %w", err)
			}
		} else {
			return fmt.Errorf("SMTP server %s does not support STARTTLS: refusing to send credentials over unencrypted connection (use port 465 with TLS instead)", smtpHost)
		}
	}
	if err := client.Auth(smtp.PlainAuth("", username, password, smtpHost)); err != nil {
		return fmt.Errorf("%s auth failed: %w", label, err)
	}
	if err := client.Mail(from); err != nil {
		return fmt.Errorf("%s MAIL FROM failed: %w", label, err)
	}
	for _, rcpt := range recipients {
		if err := client.Rcpt(rcpt); err != nil {
			return fmt.Errorf("%s RCPT TO <%s> failed: %w", label, truncateStr(rcpt, smtpMaxEchoRunes), err)
		}
	}
	w, err := client.Data()
	if err != nil {
		return fmt.Errorf("%s DATA failed: %w", label, err)
	}
	if err := writeSMTPData(w, message); err != nil {
		return fmt.Errorf("%s write failed: %w", label, err)
	}
	// Close sends the final dot and waits for the server to accept the message.
	_ = conn.SetDeadline(time.Now().Add(smtpFinalReplyTimeout))
	if err := w.Close(); err != nil {
		return fmt.Errorf("%s close failed: %w", label, err)
	}
	// The server has accepted the message. QUIT is a courtesy: its failure is ignored.
	_ = conn.SetDeadline(time.Now().Add(smtpQuitTimeout))
	_ = client.Quit()
	return nil
}

// writeSMTPData writes message to the SMTP data writer in chunks through one reused buffer.
// The data writer has no WriteString, so io.WriteString, and io.Copy from a strings.Reader,
// would copy the whole message (up to about 27 MiB) once more. The writer keeps its
// line-ending and dot-stuffing state across Write calls, so a chunk may end mid-line.
func writeSMTPData(w io.Writer, message string) error {
	buf := make([]byte, min(len(message), smtpWriteChunkBytes))
	for len(message) > 0 {
		n := copy(buf, message)
		if _, err := w.Write(buf[:n]); err != nil {
			return err
		}
		message = message[n:]
	}
	return nil
}

// ── Multipart helper ────────────────────────────────────────────────────────

// ParseMultipartBody is a helper that extracts text/plain from multipart MIME.
// Used when the raw body contains MIME boundaries.
func ParseMultipartBody(raw, boundary string) string {
	r := multipart.NewReader(strings.NewReader(raw), boundary)
	for {
		part, err := r.NextPart()
		if err != nil {
			break
		}
		ct := part.Header.Get("Content-Type")
		if strings.HasPrefix(ct, "text/plain") {
			body, err := io.ReadAll(io.LimitReader(part, 8192))
			if err == nil {
				return string(body)
			}
		}
		part.Close()
	}
	return ""
}
