package desktop

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode"

	"aurago/internal/remote"
	"aurago/internal/security"

	"github.com/gorilla/websocket"
	"golang.org/x/crypto/ssh"
	"golang.org/x/crypto/ssh/knownhosts"
)

// Codes of the "error" messages of the SSH terminal. The file endpoints and the
// agent install use the ones about the device's access data, too.
const (
	codeSSHDeviceNotFound        = "device_not_found"
	codeSSHProtocolMismatch      = "ssh_protocol_mismatch"
	codeSSHUsernameMissing       = "ssh_username_missing"
	codeSSHHostMissing           = "ssh_host_missing"
	codeSSHCredentialUnavailable = "ssh_credential_unavailable"
	codeSSHSecretMissing         = "ssh_secret_missing"
	codeSSHInteractiveLogin      = "ssh_interactive_login_required"
	codeSSHUnreachable           = "ssh_unreachable"
	codeSSHAuthFailed            = "ssh_auth_failed"
	codeSSHHostKeyChanged        = "ssh_host_key_changed"
	codeSSHHostKeyRejected       = "ssh_host_key_rejected"
	codeSSHKnownHostsUnreadable  = "ssh_known_hosts_unreadable"
	codeSSHSessionFailed         = "ssh_session_failed"
	codeSSHFailed                = "ssh_failed"
)

// Codes of a "disconnected" message that ends a login because of the user.
const (
	sshEndAuthCancelled = "auth_cancelled"
	sshEndAuthTimeout   = "auth_timeout"
)

// Limits of one question: texts come from the remote server, answers from the browser.
const (
	sshPromptTextLimit = 500
	sshPromptLimit     = 8
	sshAnswerLimit     = 4096
)

var (
	errSSHAuthCancelled   = errors.New("the sign-in was cancelled")
	errSSHAuthTimeout     = errors.New("no answer came in time")
	errSSHAuthAborted     = errors.New("the browser connection ended during the sign-in")
	errSSHHostKeyRejected = errors.New("rejected by the user")
)

// sshAccessError is a device whose access data cannot be used for SSH.
func sshAccessError(code, message string) error {
	return newFileAccessError(http.StatusConflict, code, message)
}

// errSSHSecretMissing is returned with a complete host, port and user name.
var errSSHSecretMissing = sshAccessError(codeSSHSecretMissing, "SSH secret is missing")

// sshAuthPromptMessage asks the browser for the input of one login step.
type sshAuthPromptMessage struct {
	Type        string          `json:"type"`
	Code        string          `json:"code"` // "password" or "question"
	Reason      string          `json:"reason"`
	Host        string          `json:"host"`
	Username    string          `json:"username"`
	Name        string          `json:"name,omitempty"`
	Instruction string          `json:"instruction,omitempty"`
	Prompts     []sshPromptText `json:"prompts"`
}

type sshPromptText struct {
	Text string `json:"text"`
	Echo bool   `json:"echo"`
}

// connectSSHTerminal signs in for the terminal, asking the browser where needed.
// Until it returns, only the prompts read from the socket. A failure has been
// reported to the browser when the result is nil.
func connectSSHTerminal(ctx context.Context, writer *wsBinaryWriter, host string, port int, username string, secret []byte,
	logger *slog.Logger, wait time.Duration) *ssh.Client {
	fail := func(code string, err error, format string) {
		// The reason may quote the remote server.
		_ = writer.writeText(sshStatusMessage{Type: "error", Code: code, Message: cleanSSHPromptText(fmt.Sprintf(format, err))})
	}

	address := net.JoinHostPort(host, strconv.Itoa(port))
	deadline := &sshHandshakeDeadline{}
	// Typed answers are redacted from logs while the login is under way.
	var releases []func()
	defer func() {
		for _, release := range releases {
			release()
		}
	}()
	// The first failed question or host key check decides how the failure is reported.
	var promptErr, hostKeyErr error
	asked := false

	configResult, err := buildSSHConfig(address, username, secret, logger,
		func(hostname string, _ net.Addr, key ssh.PublicKey) (bool, error) {
			accepted, err := promptSSHHostKey(writer, hostname, key, wait)
			if err != nil {
				promptErr = err
			}
			return accepted, err
		},
		func(question remote.SSHQuestion) ([]string, error) {
			defer deadline.suspend()()
			asked = true
			answers, err := promptSSHAuth(writer, address, username, question, wait)
			if err != nil {
				promptErr = err
				return nil, err
			}
			for _, answer := range answers {
				releases = append(releases, security.RegisterScopedSensitiveExact(answer))
			}
			return answers, nil
		})
	switch {
	case errors.Is(err, remote.ErrSSHKeyUnusable):
		_ = writer.writeText(sshStatusMessage{Type: "error", Code: remote.CodeSSHKeyUnusable, Message: err.Error()})
		return nil
	case err != nil: // only the known_hosts file is left that can fail
		fail(codeSSHKnownHostsUnreadable, err, "SSH configuration error: %v")
		return nil
	}
	if configResult.InsecureHostKey {
		_ = writer.writeText(sshStatusMessage{Type: "warning", Code: "insecure_host_key", Message: "SSH host key verification is disabled because known_hosts is unavailable."})
	}
	inner := configResult.Config.HostKeyCallback
	configResult.Config.HostKeyCallback = func(hostname string, remoteAddr net.Addr, key ssh.PublicKey) error {
		err := inner(hostname, remoteAddr, key)
		if err != nil {
			hostKeyErr = err
		}
		return err
	}

	client, err := dialDesktopSSH(ctx, address, configResult.Config, deadline)
	if err == nil {
		return client
	}
	var keyErr *knownhosts.KeyError
	switch {
	case errors.Is(promptErr, errSSHAuthCancelled):
		writer.writeFinal(sshStatusMessage{Type: "disconnected", Code: sshEndAuthCancelled, Message: errSSHAuthCancelled.Error()})
	case errors.Is(promptErr, errSSHAuthTimeout):
		writer.writeFinal(sshStatusMessage{Type: "disconnected", Code: sshEndAuthTimeout, Message: errSSHAuthTimeout.Error()})
	case errors.Is(promptErr, errSSHAuthAborted):
		// Nobody is left to tell.
	case errors.As(hostKeyErr, &keyErr) && len(keyErr.Want) > 0:
		fail(codeSSHHostKeyChanged, err, "SSH connection failed: %v")
	case errors.Is(hostKeyErr, errSSHHostKeyRejected):
		fail(codeSSHHostKeyRejected, err, "SSH connection failed: %v")
	case hostKeyErr != nil: // revoked, a certificate nobody vouches for, key not storable
		fail(codeSSHFailed, err, "SSH connection failed: %v")
	case remote.IsSSHAuthFailure(err):
		fail(codeSSHAuthFailed, err, "SSH connection failed: %v")
	case !asked && isSSHUnreachable(err): // a host that asked something was reached
		fail(codeSSHUnreachable, err, "SSH connection failed: %v")
	default:
		fail(codeSSHFailed, err, "SSH connection failed: %v")
	}
	return nil
}

// isSSHUnreachable: the dial failed, or the connection ended before the login.
func isSSHUnreachable(err error) bool {
	var netErr net.Error
	var opErr *net.OpError
	return errors.As(err, &netErr) || errors.As(err, &opErr) ||
		errors.Is(err, context.DeadlineExceeded) ||
		errors.Is(err, io.EOF) || errors.Is(err, io.ErrUnexpectedEOF)
}

// waitSSHAnswer reads until the browser sends a message of the wanted type.
func waitSSHAnswer(conn *websocket.Conn, wait time.Duration, wanted string) (sshControlMessage, error) {
	// The answer deadline must not outlive the prompt: it would end the session.
	defer func() { _ = conn.SetReadDeadline(time.Time{}) }()
	deadline := time.Now().Add(wait)
	for {
		_ = conn.SetReadDeadline(deadline)
		msgType, data, err := conn.ReadMessage()
		if err != nil {
			var netErr net.Error
			if errors.As(err, &netErr) && netErr.Timeout() {
				return sshControlMessage{}, errSSHAuthTimeout
			}
			return sshControlMessage{}, errSSHAuthAborted
		}
		if msgType != websocket.TextMessage {
			continue
		}
		var ctrl sshControlMessage
		err = json.Unmarshal(data, &ctrl)
		clear(data) // may hold a password
		if err != nil {
			// A wrongly typed answer is still an answer: it cancels.
			var typeErr *json.UnmarshalTypeError
			if errors.As(err, &typeErr) && ctrl.Type == wanted {
				return sshControlMessage{Type: wanted, Cancel: true}, nil
			}
			continue
		}
		if ctrl.Type == wanted {
			return ctrl, nil
		}
	}
}

func promptSSHHostKey(writer *wsBinaryWriter, hostname string, key ssh.PublicKey, wait time.Duration) (bool, error) {
	host := knownhosts.Normalize(hostname)
	fingerprint := ssh.FingerprintSHA256(key)
	message := fmt.Sprintf("Unknown SSH host key for %s (%s, %s). Trust and save this host key?", host, key.Type(), fingerprint)
	if err := writer.writeText(sshStatusMessage{
		Type:        "host_key_prompt",
		Code:        "unknown_host_key",
		Message:     message,
		Host:        host,
		KeyType:     key.Type(),
		Fingerprint: fingerprint,
	}); err != nil {
		return false, fmt.Errorf("send host key prompt: %w", err)
	}
	ctrl, err := waitSSHAnswer(writer.conn, wait, "host_key_decision")
	if err != nil {
		return false, fmt.Errorf("read host key decision: %w", err)
	}
	return ctrl.Accept, nil
}

// promptSSHAuth sends one auth_prompt and returns the answers of the browser.
func promptSSHAuth(writer *wsBinaryWriter, host, username string, question remote.SSHQuestion, wait time.Duration) ([]string, error) {
	if len(question.Prompts) > sshPromptLimit {
		return nil, fmt.Errorf("unable to authenticate: the server asked %d questions at once", len(question.Prompts))
	}
	message := sshAuthPromptMessage{Type: "auth_prompt", Code: "question", Reason: question.Reason, Host: host, Username: username,
		Name: cleanSSHPromptText(question.Name), Instruction: cleanSSHPromptText(question.Instruction)}
	if question.Password {
		message.Code = "password"
	}
	for _, prompt := range question.Prompts {
		message.Prompts = append(message.Prompts, sshPromptText{Text: cleanSSHPromptText(prompt.Text), Echo: prompt.Echo})
	}
	data, err := json.Marshal(message)
	if err != nil {
		return nil, fmt.Errorf("encode sign-in question: %w", err)
	}
	writer.mu.Lock()
	err = writer.writeLocked(websocket.TextMessage, data)
	writer.mu.Unlock()
	if err != nil {
		return nil, errSSHAuthAborted
	}

	ctrl, err := waitSSHAnswer(writer.conn, wait, "auth_answer")
	if err != nil {
		return nil, err
	}
	if ctrl.Cancel || len(ctrl.Answers) != len(question.Prompts) {
		return nil, errSSHAuthCancelled
	}
	for _, answer := range ctrl.Answers {
		if len(answer) > sshAnswerLimit {
			return nil, errSSHAuthCancelled
		}
	}
	return ctrl.Answers, nil
}

// cleanSSHPromptText strips control and bidirectional formatting characters
// from a text of the remote server and limits its length.
func cleanSSHPromptText(text string) string {
	var out strings.Builder
	count := 0
	for _, r := range strings.ToValidUTF8(text, "") {
		switch {
		case r == '\n' || r == '\t':
			r = ' '
		case unicode.IsControl(r) || unicode.Is(unicode.Bidi_Control, r):
			continue
		}
		if count == sshPromptTextLimit {
			break
		}
		out.WriteRune(r)
		count++
	}
	return strings.TrimSpace(out.String())
}
