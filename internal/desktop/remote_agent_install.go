package desktop

import (
	"bytes"
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"aurago/internal/inventory"
	"aurago/internal/remote"
	"aurago/internal/security"

	"github.com/pkg/sftp"
	"golang.org/x/crypto/ssh"
	"golang.org/x/crypto/ssh/knownhosts"
)

const (
	remoteAgentProbeTimeout   = 30 * time.Second
	remoteAgentInstallTimeout = 4 * time.Minute
	remoteAgentCleanupTimeout = 15 * time.Second
	remoteAgentWaitTimeout    = 20 * time.Second
	remoteAgentBodyLimit      = 4 << 10
)

// RemoteAgentPersonalized is a ready-to-upload agent binary with its issued
// enrollment.
type RemoteAgentPersonalized struct {
	Binary       []byte
	EnrollmentID string
	// Secrets are scrubbed from any output returned to the browser (the raw
	// enrollment token).
	Secrets []string
}

// RemoteAgentInstallOptions are the server-owned hooks of the Quick Connect
// "install AuraGo Remote over SSH" flow.
type RemoteAgentInstallOptions struct {
	// Enabled reports whether Remote Control is on.
	Enabled func() bool
	// SupervisorURL returns the wss URL agents will connect to.
	SupervisorURL func(r *http.Request) (string, error)
	// BinaryAvailable reports whether a generic agent binary exists.
	BinaryAvailable func(goos, goarch string) bool
	// Personalize issues the enrollment token and builds the binary. It is
	// called only after every preflight check passed.
	Personalize func(r *http.Request, goos, goarch, deviceName string) (RemoteAgentPersonalized, error)
	// Discard kills an issued token that will not be used.
	Discard func(enrollmentID string)
	// WaitConnected waits until the enrollment is finalized to a device that is
	// connected.
	WaitConnected func(ctx context.Context, enrollmentID string) (remoteDeviceID string, connected bool)
	// Audit records an event. Fields never carry secrets.
	Audit func(r *http.Request, event string, fields map[string]string)
}

type remoteAgentDeps struct {
	db     *sql.DB
	vault  *security.Vault
	logger *slog.Logger
	opts   RemoteAgentInstallOptions
}

var remoteAgentInstalls sync.Map // device ID -> struct{}

type remoteAgentProbeResponse struct {
	RemoteControlEnabled bool   `json:"remote_control_enabled"`
	SupervisorURL        string `json:"supervisor_url"`
	SupervisorError      string `json:"supervisor_error"`
	OS                   string `json:"os"`
	Arch                 string `json:"arch"`
	PlatformSupported    bool   `json:"platform_supported"`
	BinaryAvailable      bool   `json:"binary_available"`
	Privilege            string `json:"privilege"`
	SSHUser              string `json:"ssh_user"`
	StoredPassword       bool   `json:"stored_password"`
	Installed            bool   `json:"installed"`
	// InsecureHostKey is true when SSH host key verification is switched off
	// (remote_control.ssh_insecure_host_key), so the dialog can warn first.
	InsecureHostKey bool `json:"insecure_host_key"`
}

type remoteAgentInstallResponse struct {
	OK             bool   `json:"ok"`
	OS             string `json:"os"`
	Arch           string `json:"arch"`
	Updated        bool   `json:"updated"`
	Connected      bool   `json:"connected"`
	RemoteDeviceID string `json:"remote_device_id,omitempty"`
	Output         string `json:"output"`
}

func writeRemoteAgentJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

// HandleRemoteAgentProbe reports what installing the agent on an SSH device
// would involve. It changes nothing on the device.
func HandleRemoteAgentProbe(db *sql.DB, vault *security.Vault, logger *slog.Logger, opts RemoteAgentInstallOptions) http.HandlerFunc {
	d := &remoteAgentDeps{db: db, vault: vault, logger: logger, opts: opts}
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeRemoteFSError(w, newFileAccessError(http.StatusMethodNotAllowed, "method_not_allowed", "method not allowed"))
			return
		}
		resp, err := d.probe(r, strings.TrimSpace(r.URL.Query().Get("device_id")))
		if err != nil {
			writeRemoteFSError(w, err)
			return
		}
		writeRemoteAgentJSON(w, http.StatusOK, resp)
	}
}

func (d *remoteAgentDeps) probe(r *http.Request, deviceID string) (*remoteAgentProbeResponse, error) {
	resp := &remoteAgentProbeResponse{}
	if d.opts.Enabled == nil || !d.opts.Enabled() {
		return resp, nil
	}
	resp.RemoteControlEnabled = true
	supervisorURL, err := d.opts.SupervisorURL(r)
	if err != nil {
		resp.SupervisorError = err.Error()
		return resp, nil
	}
	resp.SupervisorURL = supervisorURL
	ctx, cancel := context.WithTimeout(r.Context(), remoteAgentProbeTimeout)
	defer cancel()
	conn, err := d.connect(ctx, deviceID)
	if err != nil {
		return nil, err
	}
	defer conn.Close()
	host, err := inspectRemoteAgentHost(ctx, conn.client, conn.sftp, conn.storedPassword)
	if err != nil {
		return nil, d.transportError(err)
	}
	resp.OS, resp.Arch, resp.PlatformSupported = host.OS, host.Arch, host.Supported
	resp.Privilege, resp.SSHUser = host.Privilege, conn.user
	resp.StoredPassword, resp.Installed = host.StoredPassword, host.Installed
	resp.InsecureHostKey = conn.insecureHostKey
	if host.Supported && d.opts.BinaryAvailable != nil {
		resp.BinaryAvailable = d.opts.BinaryAvailable(host.OS, host.Arch)
	}
	return resp, nil
}

// ---- connection ----

type remoteAgentConn struct {
	client          *ssh.Client
	sftp            *sftp.Client
	user            string
	deviceName      string
	storedPassword  bool
	insecureHostKey bool
	secret          []byte
	stop            func() bool
}

func (c *remoteAgentConn) Close() {
	if c.stop != nil {
		c.stop()
	}
	if c.sftp != nil {
		_ = c.sftp.Close()
	}
	if c.client != nil {
		_ = c.client.Close()
	}
	for i := range c.secret {
		c.secret[i] = 0
	}
}

// connect resolves the device's SSH access from the inventory, dials with host
// key capture (so unknown or changed keys surface as the coded SFTP errors) and
// opens an SFTP client on the same connection.
func (d *remoteAgentDeps) connect(ctx context.Context, deviceID string) (*remoteAgentConn, error) {
	if deviceID == "" {
		return nil, newFileAccessError(http.StatusBadRequest, "missing_device_id", "missing device_id")
	}
	device, err := inventory.GetDeviceByID(d.db, deviceID)
	if err != nil {
		return nil, newFileAccessError(http.StatusNotFound, "device_not_found", "device not found")
	}
	if p := strings.ToLower(strings.TrimSpace(device.Protocol)); p != "" && p != inventory.ProtocolSSH {
		return nil, newFileAccessError(http.StatusBadRequest, "not_ssh_device", "the agent can only be installed on SSH devices")
	}
	host, port, user, secret, err := resolveSSHAccess(device, d.db, d.vault)
	if err != nil {
		d.logger.Warn("remote agent: SSH access unresolved", "device_id", deviceID, "error", err)
		var fe *fileAccessError
		if errors.As(err, &fe) {
			return nil, fe
		}
		return nil, newFileAccessError(http.StatusBadRequest, "ssh_failed", "the SSH access of this device could not be resolved")
	}
	conn := &remoteAgentConn{user: user, deviceName: device.Name, storedPassword: secretIsPassword(secret), secret: secret}

	hk := &hostKeyCapture{deviceID: deviceID}
	address := net.JoinHostPort(host, strconv.Itoa(port))
	res, err := buildSSHConfig(address, user, secret, d.logger, hk.prompter())
	if err != nil {
		conn.Close()
		d.logger.Warn("remote agent: SSH config failed", "device_id", deviceID, "error", err)
		if errors.Is(err, remote.ErrSSHKeyUnusable) {
			return nil, newFileAccessError(http.StatusConflict, remote.CodeSSHKeyUnusable, err.Error())
		}
		return nil, newFileAccessError(http.StatusBadGateway, "ssh_unreachable", "the SSH connection could not be prepared")
	}
	conn.insecureHostKey = res.InsecureHostKey
	if res.InsecureHostKey {
		d.logger.Warn("remote agent: SSH host key verification is disabled (remote_control.ssh_insecure_host_key); the enrollment token and any password go to an unverified host", "device_id", deviceID)
	} else {
		inner := res.Config.HostKeyCallback
		res.Config.HostKeyCallback = func(hostname string, remoteAddr net.Addr, key ssh.PublicKey) error {
			err := inner(hostname, remoteAddr, key)
			var keyErr *knownhosts.KeyError
			if errors.As(err, &keyErr) && len(keyErr.Want) > 0 {
				hk.mu.Lock()
				hk.changed = true
				hk.mu.Unlock()
			}
			return err
		}
	}
	client, err := dialDesktopSSH(ctx, address, res.Config)
	if err != nil {
		conn.Close()
		classified := hk.classify(err)
		var fe *fileAccessError
		if errors.As(classified, &fe) {
			return nil, fe
		}
		if errors.Is(err, remote.ErrSSHQuestion) {
			return nil, newFileAccessError(http.StatusConflict, codeSSHInteractiveLogin, remote.ErrSSHQuestion.Error())
		}
		if isSSHAuthFailure(err) {
			return nil, newFileAccessError(http.StatusUnauthorized, "ssh_auth_failed", "the host rejected the stored SSH credential")
		}
		d.logger.Warn("remote agent: SSH dial failed", "device_id", deviceID, "error", err)
		return nil, newFileAccessError(http.StatusBadGateway, "ssh_unreachable", "the host could not be reached over SSH")
	}
	conn.client = client
	// Cancellation closes the transport.
	conn.stop = context.AfterFunc(ctx, func() { _ = client.Close() })
	sc, err := sftp.NewClient(client)
	if err != nil {
		conn.Close()
		d.logger.Warn("remote agent: SFTP unavailable", "device_id", deviceID, "error", err)
		return nil, newFileAccessError(http.StatusBadGateway, "ssh_unreachable", "the host does not offer SFTP")
	}
	conn.sftp = sc
	return conn, nil
}

func (d *remoteAgentDeps) transportError(err error) error {
	var fe *fileAccessError
	if errors.As(err, &fe) {
		return fe
	}
	d.logger.Warn("remote agent: SSH command failed", "error", err)
	return newFileAccessError(http.StatusBadGateway, "ssh_unreachable", "the SSH connection to the host failed")
}

// ---- install ----

type remoteAgentInstallState struct {
	deviceID  string
	os, arch  string
	privilege string
	updated   bool
}

// HandleRemoteAgentInstall installs (or updates) the AuraGo Remote agent on an
// SSH device.
func HandleRemoteAgentInstall(db *sql.DB, vault *security.Vault, logger *slog.Logger, opts RemoteAgentInstallOptions) http.HandlerFunc {
	d := &remoteAgentDeps{db: db, vault: vault, logger: logger, opts: opts}
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeRemoteFSError(w, newFileAccessError(http.StatusMethodNotAllowed, "method_not_allowed", "method not allowed"))
			return
		}
		var req struct {
			SudoPassword string `json:"sudo_password"`
		}
		r.Body = http.MaxBytesReader(w, r.Body, remoteAgentBodyLimit)
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil && !errors.Is(err, io.EOF) {
			writeRemoteFSError(w, newFileAccessError(http.StatusBadRequest, "invalid_body", "invalid request body"))
			return
		}
		state := &remoteAgentInstallState{deviceID: strings.TrimSpace(r.URL.Query().Get("device_id"))}
		resp, err := d.install(r, state, req.SudoPassword)
		if err != nil {
			code := "internal"
			var fe *fileAccessError
			if errors.As(err, &fe) {
				code = fe.Code
			}
			d.audit(r, "desktop_remote_agent_install_failed", state, code)
			writeRemoteFSError(w, err)
			return
		}
		d.audit(r, "desktop_remote_agent_installed", state, "")
		writeRemoteAgentJSON(w, http.StatusOK, resp)
	}
}

func (d *remoteAgentDeps) audit(r *http.Request, event string, st *remoteAgentInstallState, code string) {
	if d.opts.Audit == nil {
		return
	}
	d.opts.Audit(r, event, map[string]string{
		"device_id": st.deviceID,
		"os":        st.os,
		"arch":      st.arch,
		"privilege": st.privilege,
		"updated":   strconv.FormatBool(st.updated),
		"code":      code,
	})
}

func (d *remoteAgentDeps) install(r *http.Request, st *remoteAgentInstallState, requestSudoPassword string) (*remoteAgentInstallResponse, error) {
	if d.opts.Enabled == nil || !d.opts.Enabled() {
		return nil, newFileAccessError(http.StatusServiceUnavailable, "remote_control_disabled", "Remote Control is not enabled")
	}
	if _, err := d.opts.SupervisorURL(r); err != nil {
		return nil, newFileAccessError(http.StatusBadRequest, "supervisor_not_wss", err.Error())
	}
	if st.deviceID == "" {
		return nil, newFileAccessError(http.StatusBadRequest, "missing_device_id", "missing device_id")
	}
	if _, busy := remoteAgentInstalls.LoadOrStore(st.deviceID, struct{}{}); busy {
		return nil, newFileAccessError(http.StatusConflict, "install_in_progress", "an installation is already running for this device")
	}
	defer remoteAgentInstalls.Delete(st.deviceID)

	ctx, cancel := context.WithTimeout(r.Context(), remoteAgentInstallTimeout)
	defer cancel()
	conn, err := d.connect(ctx, st.deviceID)
	if err != nil {
		return nil, err
	}
	defer conn.Close()

	// Preflight: nothing is issued or uploaded until every check passed.
	host, err := inspectRemoteAgentHost(ctx, conn.client, conn.sftp, conn.storedPassword)
	if err != nil {
		return nil, d.transportError(err)
	}
	st.os, st.arch, st.privilege, st.updated = host.OS, host.Arch, host.Privilege, host.Installed
	if !host.Supported {
		fe := newFileAccessError(http.StatusBadRequest, "unsupported_platform", "this platform is not supported by the AuraGo Remote agent")
		fe.Extra = map[string]string{"os": host.OS, "arch": host.Arch}
		return nil, fe
	}
	if d.opts.BinaryAvailable == nil || !d.opts.BinaryAvailable(host.OS, host.Arch) {
		fe := newFileAccessError(http.StatusNotFound, "binary_missing", "the agent binary for this platform is not available on the server")
		fe.Extra = map[string]string{"file": remoteAgentBinaryFile(host.OS, host.Arch)}
		return nil, fe
	}
	switch host.Privilege {
	case agentPrivNoSudo:
		return nil, newFileAccessError(http.StatusForbidden, "sudo_unavailable", "installing needs root or sudo on the host")
	case agentPrivNotAdmin:
		return nil, newFileAccessError(http.StatusForbidden, "windows_admin_required", "installing needs an administrator account on the host")
	}
	sudoPassword := ""
	if host.Privilege == agentPrivSudoPassword {
		sudoPassword = requestSudoPassword
		if sudoPassword == "" && host.StoredPassword {
			sudoPassword = string(conn.secret)
		}
		if sudoPassword == "" {
			return nil, newFileAccessError(http.StatusPreconditionRequired, "sudo_password_required", "the sudo password is required")
		}
		_, exit, err := remoteAgentExec(ctx, conn.client, "sudo -S -p '' -v", sudoPassword+"\n")
		if err != nil {
			return nil, d.transportError(err)
		}
		if exit != 0 {
			return nil, newFileAccessError(http.StatusForbidden, "sudo_password_wrong", "the sudo password was not accepted")
		}
	}

	pers, err := d.opts.Personalize(r, host.OS, host.Arch, conn.deviceName)
	if err != nil {
		d.logger.Warn("remote agent: personalize failed", "device_id", st.deviceID, "error", err)
		return nil, newFileAccessError(http.StatusInternalServerError, "personalize_failed", "the agent binary could not be prepared")
	}
	discardOnce := sync.OnceFunc(func() {
		if d.opts.Discard != nil {
			d.opts.Discard(pers.EnrollmentID)
		}
	})
	succeeded := false
	defer func() {
		if !succeeded {
			discardOnce()
		}
	}()

	secrets := append([]string{sudoPassword}, pers.Secrets...)
	command, cleanup, err := d.stage(ctx, conn, host, st.deviceID, pers.Binary)
	defer cleanup()
	if err != nil {
		return nil, err
	}

	stdin := ""
	if sudoPassword != "" {
		stdin = sudoPassword + "\n"
	}
	out, exit, err := remoteAgentExec(ctx, conn.client, command, stdin)
	out = scrubSecrets(out, secrets...)
	if err != nil {
		return nil, d.transportError(err)
	}
	if exit != 0 {
		fe := newFileAccessError(http.StatusBadGateway, "install_failed", "the agent installer failed on the host")
		fe.Extra = map[string]string{"output": out}
		return nil, fe
	}
	succeeded = true
	resp := &remoteAgentInstallResponse{OK: true, OS: host.OS, Arch: host.Arch, Updated: host.Installed, Output: out}
	if host.Installed {
		// The existing identity is kept; the new token stays unused.
		discardOnce()
		return resp, nil
	}
	if d.opts.WaitConnected != nil {
		waitCtx, waitCancel := context.WithTimeout(ctx, remoteAgentWaitTimeout)
		resp.RemoteDeviceID, resp.Connected = d.opts.WaitConnected(waitCtx, pers.EnrollmentID)
		waitCancel()
	}
	return resp, nil
}

// stage uploads the personalized binary into a private temp location and
// returns the command that runs its installer. The returned cleanup is always
// non-nil and removes whatever was created.
func (d *remoteAgentDeps) stage(ctx context.Context, conn *remoteAgentConn, host remoteAgentHost, deviceID string, binary []byte) (string, func(), error) {
	var files []string // SFTP paths, removed in order (file, then directory)
	cleanup := func() {
		if len(files) == 0 {
			return
		}
		cctx, cancel := context.WithTimeout(context.Background(), remoteAgentCleanupTimeout)
		defer cancel()
		if removeRemoteAgentFiles(conn.sftp, files) == nil {
			return
		}
		// The transport may have been closed by a cancelled request: retry once
		// on a fresh connection so the token-bearing file never stays behind.
		c2, err := d.connect(cctx, deviceID)
		if err != nil {
			d.logger.Warn("remote agent: temp cleanup could not reconnect", "device_id", deviceID, "error", err)
			return
		}
		defer c2.Close()
		if err := removeRemoteAgentFiles(c2.sftp, files); err != nil {
			d.logger.Warn("remote agent: temp cleanup failed", "device_id", deviceID, "error", err)
		}
	}

	fail := func(msg string, cause error) (string, func(), error) {
		if cause != nil {
			d.logger.Warn("remote agent: "+msg, "device_id", deviceID, "error", cause)
		}
		if ctxErr := ctx.Err(); ctxErr != nil {
			return "", cleanup, d.transportError(ctxErr)
		}
		fe := newFileAccessError(http.StatusBadGateway, "install_failed", msg)
		fe.Extra = map[string]string{"output": msg}
		return "", cleanup, fe
	}

	var dirSFTP, fileSFTP, nativePath string
	if host.OS == "windows" {
		if !validWindowsPath(host.WinTemp) {
			return fail("the TEMP folder of the SSH user is unusable", nil)
		}
		suffix := make([]byte, 8)
		if _, err := rand.Read(suffix); err != nil {
			return fail("random name unavailable", err)
		}
		dirNative := strings.TrimRight(host.WinTemp, `\`) + `\aurago-remote-` + hex.EncodeToString(suffix)
		nativePath = dirNative + `\aurago-remote.exe`
		dirSFTP, fileSFTP = windowsToSFTPPath(dirNative), windowsToSFTPPath(nativePath)
		if err := conn.sftp.Mkdir(dirSFTP); err != nil {
			return fail("the temp folder could not be created", err)
		}
		files = []string{fileSFTP, dirSFTP}
	} else {
		out, exit, err := remoteAgentExec(ctx, conn.client, `mktemp -d "${TMPDIR:-/tmp}/aurago-remote.XXXXXXXX"`, "")
		if err != nil {
			return "", cleanup, d.transportError(err)
		}
		dir := strings.TrimSpace(out)
		if exit != 0 || !validPosixTempDir(dir) {
			return fail("the temp folder could not be created", nil)
		}
		dirSFTP, fileSFTP = dir, dir+"/aurago-remote"
		nativePath = fileSFTP
		files = []string{fileSFTP, dirSFTP}
	}

	f, err := conn.sftp.OpenFile(fileSFTP, os.O_WRONLY|os.O_CREATE|os.O_EXCL)
	if err != nil {
		return fail("the agent could not be uploaded", err)
	}
	if err := f.Chmod(0o700); err != nil && host.OS != "windows" {
		_ = f.Close()
		return fail("the uploaded agent could not be made executable", err)
	}
	if _, err := io.Copy(f, bytes.NewReader(binary)); err != nil {
		_ = f.Close()
		return fail("the agent could not be uploaded", err)
	}
	if err := f.Close(); err != nil {
		return fail("the agent could not be uploaded", err)
	}

	var command string
	switch {
	case host.OS == "windows":
		command = encodePowerShell("& " + psQuote(nativePath) + " --install\nif ($null -eq $LASTEXITCODE) { exit 1 }\nexit $LASTEXITCODE")
	case host.Privilege == agentPrivSudoNoPasswd:
		command = "sudo -n " + shQuote(nativePath) + " --install"
	case host.Privilege == agentPrivSudoPassword:
		command = "sudo -S -p '' " + shQuote(nativePath) + " --install"
	default:
		command = shQuote(nativePath) + " --install"
	}
	return command, cleanup, nil
}

func removeRemoteAgentFiles(sc *sftp.Client, paths []string) error {
	var firstErr error
	for i, p := range paths {
		var err error
		if i == len(paths)-1 {
			err = sc.RemoveDirectory(p)
		} else {
			err = sc.Remove(p)
		}
		if err != nil && !errors.Is(err, os.ErrNotExist) && firstErr == nil {
			firstErr = err
		}
	}
	return firstErr
}
