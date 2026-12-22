package desktop

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"aurago/internal/credentials"
	"aurago/internal/inventory"
	"aurago/internal/remote"
	"aurago/internal/security"

	"github.com/gorilla/websocket"
	"golang.org/x/crypto/ssh"
	"golang.org/x/crypto/ssh/knownhosts"
)

// sshUpgrader is the WebSocket upgrader for SSH terminal connections.
var sshUpgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool {
		return sameHostWebSocketOrigin(r)
	},
}

const (
	remoteProxyMaxSessionDuration = 60 * time.Minute
	remoteProxyIdleTimeout        = 5 * time.Minute
	remoteProxyWriteTimeout       = 10 * time.Second
	remoteProxyReadLimit          = 1 << 20
	remoteProxyPingInterval       = 30 * time.Second
	remoteProxyHostKeyWait        = 2 * time.Minute
	// After the remote shell exits, pending output is delivered until it ends,
	// stalls for sshDrainStallTimeout or takes longer than sshDrainMaxWait.
	sshDrainStallTimeout = remoteProxyWriteTimeout
	sshDrainMaxWait      = 30 * time.Second
)

// Codes of the "disconnected" message that ends an SSH terminal session.
const (
	sshEndIdleTimeout  = "idle_timeout"
	sshEndSessionLimit = "session_limit"
	sshEndSessionEnded = "session_ended"
)

var errProxySessionEnded = errors.New("remote session already ended")

// sshControlMessage is a JSON control message from the client.
type sshControlMessage struct {
	Type   string `json:"type"`
	Cols   int    `json:"cols,omitempty"`
	Rows   int    `json:"rows,omitempty"`
	Accept bool   `json:"accept,omitempty"`
}

// sshStatusMessage is a JSON status message from the server.
type sshStatusMessage struct {
	Type        string `json:"type"`
	Message     string `json:"message,omitempty"`
	Code        string `json:"code,omitempty"`
	Host        string `json:"host,omitempty"`
	KeyType     string `json:"key_type,omitempty"`
	Fingerprint string `json:"fingerprint,omitempty"`
	// LimitMinutes is the configured limit of an idle_timeout or session_limit end.
	LimitMinutes int `json:"limit_minutes,omitempty"`
}

type sshConfigResult struct {
	Config          *ssh.ClientConfig
	InsecureHostKey bool
}

type sshHostKeyPrompter func(hostname string, remoteAddr net.Addr, key ssh.PublicKey) (bool, error)

// wsMessage wraps a WebSocket message for channel transport.
type wsMessage struct {
	msgType int
	data    []byte
	err     error
}

// wsBinaryWriter wraps a WebSocket connection for safe concurrent binary writes.
type wsBinaryWriter struct {
	conn     *websocket.Conn
	mu       sync.Mutex
	ended    bool   // the final message is out; nothing may follow it
	onOutput func() // optional: after each delivered binary frame
	onFail   func() // optional: the browser could not be written to
}

func (w *wsBinaryWriter) Write(p []byte) (int, error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	if err := w.writeLocked(websocket.BinaryMessage, p); err != nil {
		return 0, err
	}
	if w.onOutput != nil {
		w.onOutput()
	}
	return len(p), nil
}

func (w *wsBinaryWriter) writeText(msg sshStatusMessage) error {
	data, err := json.Marshal(msg)
	if err != nil {
		return err
	}
	w.mu.Lock()
	defer w.mu.Unlock()
	return w.writeLocked(websocket.TextMessage, data)
}

// writeFinal sends msg as the last message of the connection. Only the first
// call sends; every later write is dropped.
func (w *wsBinaryWriter) writeFinal(msg sshStatusMessage) {
	data, err := json.Marshal(msg)
	if err != nil {
		return
	}
	w.mu.Lock()
	defer w.mu.Unlock()
	_ = w.writeLocked(websocket.TextMessage, data) // a browser that is gone needs no reason
	w.ended = true
}

func (w *wsBinaryWriter) writeLocked(msgType int, data []byte) error {
	if w.ended {
		return errProxySessionEnded
	}
	_ = w.conn.SetWriteDeadline(time.Now().Add(remoteProxyWriteTimeout))
	err := w.conn.WriteMessage(msgType, data)
	if err != nil && w.onFail != nil {
		w.onFail()
	}
	return err
}

// waitForSSHEnd blocks until the remote shell is over and its output has reached
// the browser. It returns false when the session is cancelled for another reason.
func waitForSSHEnd(ctx context.Context, shellDone, outputDone <-chan struct{}, sinceOutput func() time.Duration) bool {
	select {
	case <-ctx.Done():
		return false
	case <-shellDone:
	case <-outputDone:
	}
	exited := time.Now()
	tick := time.NewTicker(50 * time.Millisecond)
	defer tick.Stop()
	for shellDone != nil || outputDone != nil {
		select {
		case <-ctx.Done():
			return false
		case <-shellDone:
			shellDone = nil
		case <-outputDone:
			outputDone = nil
		case <-tick.C:
			waited := time.Since(exited)
			if waited >= sshDrainMaxWait || min(waited, sinceOutput()) >= sshDrainStallTimeout {
				return true
			}
		}
	}
	return ctx.Err() == nil
}

// HandleSSHProxy returns an http.HandlerFunc that upgrades to WebSocket
// and proxies an interactive SSH session to the requested device.
//
// Terminal output and client messages both count against the idle limit. Before
// the server ends a session it sends one "disconnected" message with the code
// idle_timeout, session_limit or session_ended.
func HandleSSHProxy(inventoryDB *sql.DB, vault *security.Vault, logger *slog.Logger, options ...RemoteProxyOptions) http.HandlerFunc {
	proxyOptions := normalizeRemoteProxyOptions(options...)
	return func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithCancel(r.Context())
		defer cancel()
		deviceID := strings.TrimSpace(r.URL.Query().Get("device_id"))
		if deviceID == "" {
			http.Error(w, "missing device_id", http.StatusBadRequest)
			return
		}

		cols := 80
		rows := 24
		if c := r.URL.Query().Get("cols"); c != "" {
			if v, err := strconv.Atoi(c); err == nil && v > 0 {
				cols = v
			}
		}
		if rr := r.URL.Query().Get("rows"); rr != "" {
			if v, err := strconv.Atoi(rr); err == nil && v > 0 {
				rows = v
			}
		}

		conn, err := sshUpgrader.Upgrade(w, r, nil)
		if err != nil {
			logger.Warn("SSH proxy WebSocket upgrade failed", "error", err)
			return
		}
		defer conn.Close()
		stopWS := context.AfterFunc(ctx, func() { _ = conn.Close() })
		defer stopWS()
		conn.SetReadLimit(remoteProxyReadLimit)

		// Every write goes through writer: the session limit may fire at any time.
		writer := &wsBinaryWriter{conn: conn, onFail: cancel}
		// end tells the browser why the session is over and only then cancels,
		// because cancelling closes the socket.
		end := func(code, message string, limit time.Duration) {
			writer.writeFinal(sshStatusMessage{Type: "disconnected", Code: code, Message: message, LimitMinutes: int(limit / time.Minute)})
			cancel()
		}
		sessionLimit := time.AfterFunc(proxyOptions.MaxSessionDuration, func() {
			end(sshEndSessionLimit, "The maximum session duration was reached", proxyOptions.MaxSessionDuration)
		})
		defer sessionLimit.Stop()
		fail := func(format string, args ...any) {
			_ = writer.writeText(sshStatusMessage{Type: "error", Message: fmt.Sprintf(format, args...)})
		}

		device, err := inventory.GetDeviceByID(inventoryDB, deviceID)
		if err != nil {
			fail("Device not found: %v", err)
			return
		}

		host, port, username, secret, err := resolveSSHAccess(device, inventoryDB, vault)
		if err != nil {
			fail("Failed to resolve SSH access: %v", err)
			return
		}

		configResult, err := buildSSHConfig(username, secret, logger, func(hostname string, remoteAddr net.Addr, key ssh.PublicKey) (bool, error) {
			return promptSSHHostKey(writer, hostname, key, proxyOptions.hostKeyWait)
		})
		if errors.Is(err, remote.ErrSSHKeyUnusable) {
			_ = writer.writeText(sshStatusMessage{Type: "error", Code: remote.CodeSSHKeyUnusable, Message: err.Error()})
			return
		}
		if err != nil {
			fail("SSH configuration error: %v", err)
			return
		}
		if configResult.InsecureHostKey {
			_ = writer.writeText(sshStatusMessage{Type: "warning", Code: "insecure_host_key", Message: "SSH host key verification is disabled because known_hosts is unavailable."})
		}

		addr := net.JoinHostPort(host, strconv.Itoa(port))
		client, err := dialDesktopSSH(ctx, addr, configResult.Config)
		if err != nil {
			fail("SSH connection failed: %v", err)
			return
		}
		defer client.Close()
		stopSSH := context.AfterFunc(ctx, func() { _ = client.Close() })
		defer stopSSH()

		session, err := client.NewSession()
		if err != nil {
			fail("SSH session failed: %v", err)
			return
		}
		defer session.Close()

		modes := ssh.TerminalModes{
			ssh.ECHO:          1,
			ssh.TTY_OP_ISPEED: 14400,
			ssh.TTY_OP_OSPEED: 14400,
		}
		if err := session.RequestPty("xterm-256color", rows, cols, modes); err != nil {
			fail("PTY request failed: %v", err)
			return
		}

		stdinPipe, err := session.StdinPipe()
		if err != nil {
			fail("SSH stdin pipe failed: %v", err)
			return
		}
		defer stdinPipe.Close()

		stdoutPipe, err := session.StdoutPipe()
		if err != nil {
			fail("SSH stdout pipe failed: %v", err)
			return
		}

		stderrPipe, err := session.StderrPipe()
		if err != nil {
			fail("SSH stderr pipe failed: %v", err)
			return
		}

		if err := session.Shell(); err != nil {
			fail("SSH shell failed: %v", err)
			return
		}

		if err := writer.writeText(sshStatusMessage{Type: "connected", Message: "SSH session established"}); err != nil {
			logger.Warn("failed to send connected status", "error", err)
			return
		}

		// Activity times are offsets from started (monotonic clock).
		started := time.Now()
		var lastActivity, lastOutput atomic.Int64
		writer.onOutput = func() {
			now := int64(time.Since(started))
			lastOutput.Store(now)
			lastActivity.Store(now)
		}

		var copies sync.WaitGroup
		for _, pipe := range []io.Reader{stdoutPipe, stderrPipe} {
			copies.Add(1)
			go func() {
				defer copies.Done()
				_, _ = io.Copy(writer, pipe)
			}()
		}
		outputDone := make(chan struct{})
		go func() {
			copies.Wait()
			close(outputDone)
		}()
		shellDone := make(chan struct{})
		go func() {
			_ = session.Wait()
			close(shellDone)
		}()
		go func() {
			sinceOutput := func() time.Duration { return time.Since(started) - time.Duration(lastOutput.Load()) }
			if waitForSSHEnd(ctx, shellDone, outputDone, sinceOutput) {
				end(sshEndSessionEnded, "The remote session has ended", 0)
			}
		}()

		// Idle limit: neither output nor client messages for IdleTimeout.
		go func() {
			timer := time.NewTimer(proxyOptions.IdleTimeout)
			defer timer.Stop()
			for {
				select {
				case <-ctx.Done():
					return
				case <-timer.C:
					quiet := time.Since(started) - time.Duration(lastActivity.Load())
					if rest := proxyOptions.IdleTimeout - quiet; rest > 0 {
						timer.Reset(rest)
						continue
					}
					end(sshEndIdleTimeout, "The session was closed after a period without activity", proxyOptions.IdleTimeout)
					return
				}
			}
		}()

		// A browser that vanished answers no ping: the read deadline then frees
		// the session even while output still counts as activity.
		pongWait := 3 * proxyOptions.pingInterval
		conn.SetPongHandler(func(string) error { return conn.SetReadDeadline(time.Now().Add(pongWait)) })
		go func() {
			ping := time.NewTicker(proxyOptions.pingInterval)
			defer ping.Stop()
			for {
				select {
				case <-ctx.Done():
					return
				case <-ping.C:
					// A failed ping is left to the read deadline.
					_ = conn.WriteControl(websocket.PingMessage, nil, time.Now().Add(remoteProxyWriteTimeout))
				}
			}
		}()

		// Read WebSocket messages in a goroutine so context cancellation can interrupt.
		// It is the connection's only reader from here on.
		msgCh := make(chan wsMessage, 1)
		go func() {
			defer close(msgCh)
			for {
				_ = conn.SetReadDeadline(time.Now().Add(pongWait))
				mt, data, err := conn.ReadMessage()
				select {
				case <-ctx.Done():
					return
				case msgCh <- wsMessage{msgType: mt, data: data, err: err}:
					if err != nil {
						return
					}
				}
			}
		}()

		for {
			select {
			case <-ctx.Done():
				return
			case msg, ok := <-msgCh:
				if !ok || msg.err != nil {
					if msg.err != nil && websocket.IsUnexpectedCloseError(msg.err, websocket.CloseGoingAway, websocket.CloseNormalClosure, websocket.CloseNoStatusReceived) {
						logger.Warn("SSH proxy WebSocket read error", "error", msg.err)
					}
					return
				}
				lastActivity.Store(int64(time.Since(started)))

				if msg.msgType == websocket.BinaryMessage {
					// A failed write means the shell is going away; returning here
					// would cut off its last output and the session_ended message.
					if _, werr := stdinPipe.Write(msg.data); werr != nil {
						logger.Debug("SSH proxy stdin write error", "error", werr)
					}
				} else if msg.msgType == websocket.TextMessage {
					var ctrl sshControlMessage
					if jerr := json.Unmarshal(msg.data, &ctrl); jerr != nil {
						continue
					}
					if ctrl.Type == "resize" && ctrl.Cols > 0 && ctrl.Rows > 0 {
						if werr := session.WindowChange(ctrl.Rows, ctrl.Cols); werr != nil {
							logger.Warn("SSH proxy window change failed", "error", werr)
						}
					}
				}
			}
		}
	}
}

func promptSSHHostKey(writer *wsBinaryWriter, hostname string, key ssh.PublicKey, wait time.Duration) (bool, error) {
	conn := writer.conn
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

	// The answer deadline must not outlive the prompt: it would end the session.
	defer func() { _ = conn.SetReadDeadline(time.Time{}) }()
	deadline := time.Now().Add(wait)
	for {
		_ = conn.SetReadDeadline(deadline)
		msgType, data, err := conn.ReadMessage()
		if err != nil {
			return false, fmt.Errorf("read host key decision: %w", err)
		}
		if msgType != websocket.TextMessage {
			continue
		}

		var ctrl sshControlMessage
		if err := json.Unmarshal(data, &ctrl); err != nil {
			continue
		}
		if ctrl.Type == "host_key_decision" {
			return ctrl.Accept, nil
		}
	}
}

// resolveSSHAccess resolves host, port, username and secret for a device,
// following the same logic as the agent's resolveDeviceSSHAccess.
func resolveSSHAccess(device inventory.DeviceRecord, inventoryDB *sql.DB, vault *security.Vault) (host string, port int, username string, secret []byte, err error) {
	protocol := strings.ToLower(strings.TrimSpace(device.Protocol))
	if protocol != "" && protocol != inventory.ProtocolSSH {
		return "", 0, "", nil, fmt.Errorf("device protocol %q does not support SSH; set protocol to %q before using SSH or SFTP", protocol, inventory.ProtocolSSH)
	}

	host = device.ConnectHost("")
	username = strings.TrimSpace(device.Username)
	port = device.Port
	if port <= 0 {
		port = 22
	}
	secretID := strings.TrimSpace(device.VaultSecretID)

	if strings.TrimSpace(device.CredentialID) != "" {
		cred, err := credentials.GetByID(inventoryDB, device.CredentialID)
		if err != nil {
			return "", 0, "", nil, fmt.Errorf("linked credential could not be loaded")
		}
		host = device.ConnectHost(cred.Host)
		if strings.TrimSpace(cred.Username) != "" {
			username = strings.TrimSpace(cred.Username)
		}
		switch {
		case strings.TrimSpace(cred.CertificateVaultID) != "":
			secretID = strings.TrimSpace(cred.CertificateVaultID)
		case strings.TrimSpace(cred.PasswordVaultID) != "":
			secretID = strings.TrimSpace(cred.PasswordVaultID)
		default:
			return "", 0, "", nil, fmt.Errorf("linked credential %q has neither password nor certificate stored in the vault", cred.Name)
		}
	}

	if host == "" {
		return "", 0, "", nil, fmt.Errorf("device host is missing")
	}
	if username == "" {
		return "", 0, "", nil, fmt.Errorf("SSH username is missing")
	}
	if secretID == "" {
		return "", 0, "", nil, fmt.Errorf("SSH secret is missing")
	}
	if vault == nil {
		return "", 0, "", nil, fmt.Errorf("vault is not available")
	}

	secretStr, err := vault.ReadSecret(secretID)
	if err != nil {
		return "", 0, "", nil, fmt.Errorf("read vault secret: %w", err)
	}

	return host, port, username, []byte(secretStr), nil
}

// buildSSHConfig creates an ssh.ClientConfig, auto-detecting password vs private-key auth
// (remote.SSHAuthMethod; unusable key material returns remote.ErrSSHKeyUnusable).
// Host-key verification follows the desktop Quick Connect policy: prefer
// known_hosts and prompt the user before storing a new host key.
func buildSSHConfig(user string, secret []byte, logger *slog.Logger, prompter sshHostKeyPrompter) (sshConfigResult, error) {
	method, err := remote.SSHAuthMethod(secret)
	if err != nil {
		return sshConfigResult{}, err
	}

	var hostKeyCallback ssh.HostKeyCallback
	insecureHostKey := false
	if remote.InsecureHostKey {
		hostKeyCallback = ssh.InsecureIgnoreHostKey() //nolint:gosec
		insecureHostKey = true
	} else {
		knownHostsFile, err := defaultKnownHostsFile()
		if err != nil {
			return sshConfigResult{}, err
		}
		hostKeyCallback, err = knownHostsCallback(knownHostsFile, prompter, logger)
		if err != nil {
			return sshConfigResult{}, err
		}
	}

	return sshConfigResult{Config: &ssh.ClientConfig{
		User:            user,
		Auth:            []ssh.AuthMethod{method},
		HostKeyCallback: hostKeyCallback,
		Timeout:         15 * time.Second,
	}, InsecureHostKey: insecureHostKey}, nil
}

func defaultKnownHostsFile() (string, error) {
	homeDir, err := os.UserHomeDir()
	if err != nil {
		return "", fmt.Errorf("SSH host key verification failed: find user home directory: %w", err)
	}
	return filepath.Join(homeDir, ".ssh", "known_hosts"), nil
}

func knownHostsCallback(knownHostsFile string, prompter sshHostKeyPrompter, logger *slog.Logger) (ssh.HostKeyCallback, error) {
	cb, err := knownhosts.New(knownHostsFile)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) && prompter != nil {
			return func(hostname string, remoteAddr net.Addr, key ssh.PublicKey) error {
				return promptAndStoreHostKey(knownHostsFile, prompter, logger, hostname, remoteAddr, key)
			}, nil
		}
		if errors.Is(err, os.ErrNotExist) {
			return nil, fmt.Errorf("SSH host key verification failed: no known_hosts file found at ~/.ssh/known_hosts. Add the host key with 'ssh-keyscan <host> >> ~/.ssh/known_hosts' or connect through Quick Connect and approve the host key prompt")
		}
		return nil, fmt.Errorf("SSH host key verification failed: load known_hosts: %w", err)
	}
	if prompter == nil {
		return cb, nil
	}

	return func(hostname string, remoteAddr net.Addr, key ssh.PublicKey) error {
		err := cb(hostname, remoteAddr, key)
		if err == nil {
			return nil
		}

		var keyErr *knownhosts.KeyError
		if errors.As(err, &keyErr) && len(keyErr.Want) == 0 {
			return promptAndStoreHostKey(knownHostsFile, prompter, logger, hostname, remoteAddr, key)
		}
		return err
	}, nil
}

func promptAndStoreHostKey(knownHostsFile string, prompter sshHostKeyPrompter, logger *slog.Logger, hostname string, remoteAddr net.Addr, key ssh.PublicKey) error {
	accepted, err := prompter(hostname, remoteAddr, key)
	if err != nil {
		return fmt.Errorf("host key prompt failed: %w", err)
	}
	if !accepted {
		return fmt.Errorf("SSH host key for %s was rejected by the user", knownhosts.Normalize(hostname))
	}
	if err := appendKnownHostKey(knownHostsFile, hostname, remoteAddr, key); err != nil {
		return fmt.Errorf("store SSH host key: %w", err)
	}
	if logger != nil {
		logger.Info("stored SSH host key exception", "host", knownhosts.Normalize(hostname), "key_type", key.Type())
	}
	return nil
}

func appendKnownHostKey(knownHostsFile string, hostname string, remoteAddr net.Addr, key ssh.PublicKey) error {
	if err := os.MkdirAll(filepath.Dir(knownHostsFile), 0o700); err != nil {
		return fmt.Errorf("create .ssh directory: %w", err)
	}

	addresses := []string{hostname}
	if remoteAddr != nil {
		if remote := strings.TrimSpace(remoteAddr.String()); remote != "" && remote != hostname {
			addresses = append(addresses, remote)
		}
	}

	file, err := os.OpenFile(knownHostsFile, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	defer file.Close()

	if _, err := fmt.Fprintln(file, knownhosts.Line(addresses, key)); err != nil {
		return err
	}
	return nil
}
