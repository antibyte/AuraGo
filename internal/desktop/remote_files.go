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
	"path"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"aurago/internal/inventory"
	"aurago/internal/remote"
	"aurago/internal/security"

	"github.com/pkg/sftp"
	"golang.org/x/crypto/ssh"
	"golang.org/x/crypto/ssh/knownhosts"
)

// Error codes returned in the JSON error body of the file endpoints.
const (
	codeUnknownHostKey      = "unknown_host_key"
	codeHostKeyChanged      = "host_key_changed"
	codeHostKeyMismatch     = "host_key_mismatch"
	codeHostKeyNotPending   = "host_key_not_pending"
	codeFileAccessAdmin     = "file_access_admin_required"
	codeFileAccessDisabled  = "file_access_disabled"
	codeFileAccessUnsupport = "file_access_unsupported"
	codeFileAccessNoBackend = "file_access_unavailable"
	codeFileAccessBackoff   = "file_access_auth_backoff"
	codeInvalidRoot         = "invalid_root"
	codeRootNotAvailable    = "root_not_available"
	codePathBlocked         = "remote_path_blocked"
	codePermissionDenied    = "remote_permission_denied"
	codeRemoteNotFound      = "remote_not_found"
	codeDestinationExists   = "destination_exists"
	codeDestinationIsDir    = "destination_is_directory"
	codeCopyDirUnsupported  = "copy_directory_unsupported"
	codeUploadTooLarge      = "upload_too_large"
)

// RemoteFilesOptions carries the per-route policy of the file endpoints.
type RemoteFilesOptions struct {
	// AllowStoredRDPSecret reports whether the caller may make the server use
	// a stored RDP credential for file access. nil means never (fail closed).
	AllowStoredRDPSecret func(*http.Request) bool
	// Audit receives audit events; it never gets secrets.
	Audit RDPAuditFunc
}

// remoteFilesDeps bundles the dependencies the handlers hand to the opener.
type remoteFilesDeps struct {
	db     *sql.DB
	vault  *security.Vault
	logger *slog.Logger
	opts   RemoteFilesOptions
	// filesystem is set per request: the client asked for root "filesystem".
	filesystem bool
}

func newRemoteFilesDeps(db *sql.DB, vault *security.Vault, logger *slog.Logger, opts []RemoteFilesOptions) remoteFilesDeps {
	if logger == nil {
		logger = slog.New(slog.NewTextHandler(io.Discard, nil))
	}
	deps := remoteFilesDeps{db: db, vault: vault, logger: logger}
	if len(opts) > 0 {
		deps.opts = opts[0]
	}
	return deps
}

// remoteFS is the file backend behind the /api/desktop/sftp/* endpoints. Paths
// are already normalised by normalizeSFTPRemotePath: relative to the home or
// share ("." is its top), or absolute for the SFTP root "filesystem".
type remoteFS interface {
	Backend() string   // "sftp" | "smb"
	RootLabel() string // "~" for SFTP, share name for SMB
	ReadDir(ctx context.Context, p string) ([]sftpEntry, error)
	Stat(ctx context.Context, p string) (sftpEntry, error)
	// Lstat describes p itself; a missing path matches os.ErrNotExist.
	Lstat(ctx context.Context, p string) (remoteInfo, error)
	// FollowLinks returns the path a write to p lands on.
	FollowLinks(ctx context.Context, p string) (string, error)
	Mkdir(ctx context.Context, p string) error
	Remove(ctx context.Context, p string, isDir bool) error
	// Rename does not replace an existing destination.
	Rename(ctx context.Context, from, to string) error
	// Replace renames from over to, replacing an existing file.
	Replace(ctx context.Context, from, to string) error
	Open(ctx context.Context, p string) (io.ReadCloser, int64, error)
	Create(ctx context.Context, p string) (io.WriteCloser, error)
	Close() error
}

// remoteFSOpener is a test seam.
var remoteFSOpener = openRemoteFS

// fileAccessError is an error with an HTTP status and a stable machine code.
type fileAccessError struct {
	Status     int
	Code       string
	Msg        string
	Extra      map[string]string
	RetryAfter int // seconds, 0 = none
}

func (e *fileAccessError) Error() string { return e.Msg }

func newFileAccessError(status int, code, msg string) *fileAccessError {
	return &fileAccessError{Status: status, Code: code, Msg: msg}
}

// writeRemoteFSError writes err as JSON: {error, code?, ...}. Unclassified
// errors keep the historic 502 with {error}.
func writeRemoteFSError(w http.ResponseWriter, err error) {
	var fe *fileAccessError
	if !errors.As(err, &fe) {
		jsonSFTPError(w, err.Error(), http.StatusBadGateway)
		return
	}
	body := map[string]any{"error": fe.Msg, "code": fe.Code}
	for k, v := range fe.Extra {
		body[k] = v
	}
	w.Header().Set("Content-Type", "application/json")
	if fe.RetryAfter > 0 {
		w.Header().Set("Retry-After", strconv.Itoa(fe.RetryAfter))
		body["retry_after"] = fe.RetryAfter
	}
	w.WriteHeader(fe.Status)
	_ = json.NewEncoder(w).Encode(body)
}

// hostKeyCapture records host keys seen during a handshake without ever
// trusting them (unless acceptFingerprint matches), so the secret is never
// sent to an unverified host.
type hostKeyCapture struct {
	mu                sync.Mutex
	acceptFingerprint string
	deviceID          string // when set, an unknown key is recorded as pending trust
	seenHost          string
	seenKey           ssh.PublicKey
	accepted          bool
	changed           bool
}

func (c *hostKeyCapture) prompter() sshHostKeyPrompter {
	return func(hostname string, _ net.Addr, key ssh.PublicKey) (bool, error) {
		c.mu.Lock()
		defer c.mu.Unlock()
		c.seenHost = knownhosts.Normalize(hostname)
		c.seenKey = key
		if c.acceptFingerprint != "" && ssh.FingerprintSHA256(key) == c.acceptFingerprint {
			c.accepted = true
			return true, nil
		}
		return false, nil
	}
}

// classify turns a failed dial into a coded error when the capture explains it.
func (c *hostKeyCapture) classify(err error) error {
	if c == nil {
		return err
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.changed {
		return newFileAccessError(http.StatusConflict, codeHostKeyChanged,
			"the SSH host key of this host has changed; file access is blocked until known_hosts is fixed")
	}
	if c.seenKey != nil && !c.accepted {
		if c.deviceID != "" {
			hostKeyPending.add(c.deviceID, ssh.FingerprintSHA256(c.seenKey))
		}
		fe := newFileAccessError(http.StatusConflict, codeUnknownHostKey, "unknown SSH host key; confirm the fingerprint to trust it")
		fe.Extra = map[string]string{
			"host":        c.seenHost,
			"key_type":    c.seenKey.Type(),
			"fingerprint": ssh.FingerprintSHA256(c.seenKey),
		}
		return fe
	}
	return err
}

func isSSHAuthFailure(err error) bool { return remote.IsSSHAuthFailure(err) }

// dialSFTPClient dials host:port, authenticates and opens an SFTP client. With
// a non-nil hk the host key is captured instead of prompted for, and host key
// problems are returned as coded errors.
func dialSFTPClient(ctx context.Context, host string, port int, user string, secret []byte, logger *slog.Logger, hk *hostKeyCapture) (*sftp.Client, *ssh.Client, func(), error) {
	var prompter sshHostKeyPrompter
	if hk != nil {
		prompter = hk.prompter()
	}
	addr := net.JoinHostPort(host, strconv.Itoa(port))
	res, err := buildSSHConfig(addr, user, secret, logger, prompter)
	if errors.Is(err, remote.ErrSSHKeyUnusable) {
		return nil, nil, nil, newFileAccessError(http.StatusConflict, remote.CodeSSHKeyUnusable, err.Error())
	}
	if err != nil {
		return nil, nil, nil, fmt.Errorf("SSH config: %w", err)
	}
	if hk != nil && !res.InsecureHostKey {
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
	sshClient, err := dialDesktopSSH(ctx, addr, res.Config)
	if errors.Is(err, remote.ErrSSHQuestion) {
		// Coded, so that it is not counted as a rejected password.
		return nil, nil, nil, newFileAccessError(http.StatusConflict, codeSSHInteractiveLogin, err.Error())
	}
	if err != nil {
		return nil, nil, nil, hk.classify(fmt.Errorf("SSH dial: %w", err))
	}
	sftpClient, err := sftp.NewClient(sshClient)
	if err != nil {
		sshClient.Close()
		return nil, nil, nil, fmt.Errorf("SFTP client: %w", err)
	}
	cleanup := func() {
		sftpClient.Close()
		sshClient.Close()
	}
	return sftpClient, sshClient, cleanup, nil
}

// connectSFTP opens an SFTP client for an SSH device. Kept for callers that
// work on a raw client; the HTTP handlers go through remoteFSOpener.
func connectSFTP(deviceID string, inventoryDB *sql.DB, vault *security.Vault, logger *slog.Logger) (*sftp.Client, func(), error) {
	device, err := inventory.GetDeviceByID(inventoryDB, deviceID)
	if err != nil {
		return nil, nil, fmt.Errorf("device not found: %w", err)
	}
	host, port, username, secret, err := resolveSSHAccess(device, inventoryDB, vault)
	if err != nil {
		return nil, nil, fmt.Errorf("resolve SSH access: %w", err)
	}
	client, _, cleanup, err := dialSFTPClient(context.Background(), host, port, username, secret, logger, nil)
	return client, cleanup, err
}

// openRemoteFS resolves the device's file target from the inventory (never from
// the request), applies the RDP gate and backoff, and leases a connection:
// an idle one for the same target or a new one. Every check runs before the
// pool is asked.
func openRemoteFS(r *http.Request, deviceID string, deps remoteFilesDeps) (remoteFS, error) {
	ctx := r.Context()
	device, err := inventory.GetDeviceByID(deps.db, deviceID)
	if err != nil {
		remoteConns.dropDevice(deviceID)
		return nil, fmt.Errorf("device not found: %w", err)
	}
	protocol := strings.ToLower(strings.TrimSpace(device.Protocol))
	isRDP := protocol == inventory.ProtocolRDP
	if isRDP && (deps.opts.AllowStoredRDPSecret == nil || !deps.opts.AllowStoredRDPSecret(r)) {
		return nil, newFileAccessError(http.StatusForbidden, codeFileAccessAdmin,
			"file access to RDP devices needs a signed-in administrator session")
	}
	if isRDP && deps.filesystem {
		return nil, newFileAccessError(http.StatusForbidden, codeRootNotAvailable,
			"RDP devices offer only the home folder or share")
	}

	var settings inventory.FileAccess
	if isRDP {
		settings, err = inventory.GetDeviceFileAccess(deps.db, deviceID)
		if err != nil {
			return nil, err
		}
		if settings.Mode == inventory.FileAccessOff {
			remoteConns.dropDevice(deviceID)
			return nil, newFileAccessError(http.StatusForbidden, codeFileAccessDisabled, "file access is off for this device")
		}
		if remaining := fileAuthBackoff.remaining(deviceID); remaining > 0 {
			return nil, backoffError(remaining)
		}
		if settings.Mode == inventory.FileAccessAuto {
			host, _, _, _, rerr := resolveRDPTarget(device, deps.db)
			if rerr != nil {
				return nil, rerr
			}
			backend, perr := probeFileBackend(ctx, deviceID, host, settings)
			if perr != nil {
				return nil, perr
			}
			settings.Mode = backend
		}
	}

	target, err := resolveFileTarget(device, deps.db, deps.vault, settings)
	if err != nil {
		remoteConns.dropDevice(deviceID)
		return nil, err
	}
	defer func() {
		for i := range target.Secret {
			target.Secret[i] = 0
		}
	}()

	roots := []string{remoteRootHome}
	if !isRDP {
		roots = append(roots, remoteRootFilesystem)
	}
	print := fingerprintTarget(target) // before the secret is zeroed
	if conn := remoteConns.take(ctx, deviceID, print); conn != nil {
		return newRemoteLease(ctx, conn, roots), nil
	}
	conn := &pooledRemote{deviceID: deviceID, print: print}

	switch target.Backend {
	case inventory.FileAccessSMB:
		fsys, err := openSMBFS(ctx, target)
		if err != nil {
			return nil, noteFileDialFailure(deviceID, isRDP, settings, err, smbIsAuthFailure(err))
		}
		conn.fsys, conn.probe, conn.created = fsys, fsys.client.Ping, time.Now()
	default:
		hk := &hostKeyCapture{deviceID: deviceID}
		client, sshClient, cleanup, err := dialSFTPClient(ctx, target.Host, target.Port, target.Username, target.Secret, deps.logger, hk)
		if err != nil {
			return nil, noteFileDialFailure(deviceID, isRDP, settings, err, isSSHAuthFailure(err))
		}
		fsys := &sftpFS{client: client, ssh: sshClient, cleanup: cleanup}
		conn.fsys, conn.probe, conn.created = fsys, fsys.probe, time.Now()
		// A connection that dies while idle leaves the pool on its own.
		go func() {
			_ = client.Wait()
			conn.dead.Store(true)
			remoteConns.discard(conn)
		}()
	}
	fileAuthBackoff.clear(deviceID)
	return newRemoteLease(ctx, conn, roots), nil
}

// noteFileDialFailure records an auth failure (RDP devices only) and drops the
// cached auto-probe result, then returns err (or the backoff error).
func noteFileDialFailure(deviceID string, isRDP bool, settings inventory.FileAccess, err error, authFailure bool) error {
	probeCache.drop(deviceID)
	var fe *fileAccessError
	if errors.As(err, &fe) {
		return err
	}
	if isRDP && authFailure {
		fileAuthBackoff.record(deviceID)
		return fmt.Errorf("the host rejected the stored credential: %w", err)
	}
	return err
}

// ---- SFTP backend ----

// sftpFS is one SFTP connection. It applies the system folder rule to every
// path it is given.
type sftpFS struct {
	client  *sftp.Client
	ssh     *ssh.Client
	cleanup func()
	once    sync.Once

	homeOnce sync.Once
	homeDir  string // "" when the server did not tell it

	// lost is set when the connection failed in a call whose error is not
	// reported, so that it is not reused.
	lost atomic.Bool
}

func (f *sftpFS) damaged() bool { return f.lost.Load() }

// home asks the server once per connection where the home folder is.
func (f *sftpFS) home() string {
	f.homeOnce.Do(func() {
		if dir, err := f.client.RealPath("."); err == nil && path.IsAbs(dir) {
			f.homeDir = path.Clean(dir)
		}
	})
	return f.homeDir
}

func (f *sftpFS) check(paths ...string) error {
	for _, p := range paths {
		if err := checkSystemFolder(p, f.home()); err != nil {
			return err
		}
	}
	return nil
}

// checkChange is check for an operation that changes something. It also applies
// the rule to the real place of each path, so that a linked folder cannot lead
// a change into a system folder. The last component is not resolved: a link
// there is checked hop by hop by FollowLinks.
func (f *sftpFS) checkChange(paths ...string) error {
	if err := f.check(paths...); err != nil {
		return err // no round trip needed
	}
	parents := make(map[string]string, len(paths)) // parent -> real path, "" if unknown
	for _, p := range paths {
		parent := path.Dir(p)
		actual, asked := parents[parent]
		if !asked {
			var err error
			actual, err = f.client.RealPath(parent)
			if err != nil {
				if !plainRemoteError(err) {
					f.lost.Store(true)
					return err
				}
				// A missing parent is answered by the operation itself. A server
				// without RealPath does not tell the home either.
				actual = ""
			}
			parents[parent] = actual
		}
		if !path.IsAbs(actual) {
			continue
		}
		// The home is physical too: both come from RealPath.
		if err := checkSystemFolder(path.Join(actual, path.Base(p)), f.home()); err != nil {
			return err
		}
	}
	return nil
}

func (f *sftpFS) probe(ctx context.Context) error {
	done := make(chan error, 1)
	go func() {
		// Any reply, also a refusal, shows that the server is there.
		_, _, err := f.ssh.SendRequest("keepalive@openssh.com", true, nil)
		done <- err
	}()
	select {
	case err := <-done:
		return err
	case <-ctx.Done():
		return ctx.Err() // closing the connection ends the request
	}
}

func (f *sftpFS) Backend() string   { return "sftp" }
func (f *sftpFS) RootLabel() string { return "~" }

func sftpEntryFromInfo(info os.FileInfo) sftpEntry {
	return sftpEntry{
		Name:    info.Name(),
		Size:    info.Size(),
		Mode:    info.Mode().String(),
		ModTime: info.ModTime().Format(time.RFC3339),
		IsDir:   info.IsDir(),
	}
}

func (f *sftpFS) ReadDir(ctx context.Context, p string) ([]sftpEntry, error) {
	if err := f.check(p); err != nil {
		return nil, err
	}
	infos, err := f.client.ReadDir(p)
	if err != nil {
		return nil, err
	}
	out := make([]sftpEntry, 0, len(infos))
	var links []int
	for _, e := range infos {
		entry := sftpEntryFromInfo(e)
		if e.Mode()&os.ModeSymlink != 0 {
			entry.IsLink = true
			if len(links) < maxListedLinks && f.check(path.Join(p, e.Name())) == nil {
				links = append(links, len(out))
			}
		}
		out = append(out, entry)
	}
	f.resolveLinks(ctx, p, out, links)
	return out, nil
}

const (
	maxListedLinks  = 1000 // links of one listing that are resolved
	linkStatWorkers = 32
)

// resolveLinks takes is_dir and size of the linked entries from their targets,
// so that a link to a folder can be opened. A link that cannot be resolved
// stays as it is. All workers have ended when it returns.
func (f *sftpFS) resolveLinks(ctx context.Context, dir string, entries []sftpEntry, links []int) {
	var (
		wg   sync.WaitGroup
		next atomic.Int64
	)
	for range min(linkStatWorkers, len(links)) {
		wg.Add(1)
		go func() {
			defer wg.Done()
			// A cancelled request also closes the connection, which ends a
			// Stat that is under way.
			for ctx.Err() == nil && !f.lost.Load() {
				i := int(next.Add(1)) - 1
				if i >= len(links) {
					return
				}
				entry := &entries[links[i]] // each index has one worker
				info, err := f.client.Stat(path.Join(dir, entry.Name))
				if err != nil {
					if !plainRemoteError(err) {
						f.lost.Store(true)
					}
					continue
				}
				entry.IsDir, entry.Size = info.IsDir(), info.Size()
			}
		}()
	}
	wg.Wait()
}

func (f *sftpFS) Stat(_ context.Context, p string) (sftpEntry, error) {
	if err := f.check(p); err != nil {
		return sftpEntry{}, err
	}
	info, err := f.client.Stat(p)
	if err != nil {
		return sftpEntry{}, err
	}
	return sftpEntryFromInfo(info), nil
}

func (f *sftpFS) Lstat(_ context.Context, p string) (remoteInfo, error) {
	if err := f.check(p); err != nil {
		return remoteInfo{}, err
	}
	info, err := f.client.Lstat(p)
	if err != nil {
		return remoteInfo{}, err
	}
	out := remoteInfo{
		IsDir:     info.IsDir(),
		IsLink:    info.Mode()&os.ModeSymlink != 0,
		IsRegular: info.Mode().IsRegular(),
		Perm:      info.Mode().Perm(),
	}
	// A server that sends no permissions must not make us chmod 000.
	if st, ok := info.Sys().(*sftp.FileStat); ok && st.Mode != 0 {
		out.HasPerm = true
	}
	return out, nil
}

// FollowLinks follows the symbolic link chain at p. Every hop passes the system
// folder rule; a dangling link ends at its missing target.
func (f *sftpFS) FollowLinks(_ context.Context, p string) (string, error) {
	for hops := 0; ; hops++ {
		if err := f.check(p); err != nil {
			return "", err
		}
		info, err := f.client.Lstat(p)
		if errors.Is(err, os.ErrNotExist) {
			return p, nil
		}
		if err != nil {
			return "", err
		}
		if info.Mode()&os.ModeSymlink == 0 {
			return p, nil
		}
		if hops == maxSymlinkHops {
			return "", errTooManyLinks
		}
		target, err := readLink(f.client, p)
		if err != nil {
			return "", err
		}
		if p, err = linkDestination(f.client, p, target, f.home()); err != nil {
			return "", err
		}
	}
}

func (f *sftpFS) Mkdir(_ context.Context, p string) error {
	if err := f.checkChange(p); err != nil {
		return err
	}
	return f.client.Mkdir(p)
}

func (f *sftpFS) Remove(_ context.Context, p string, isDir bool) error {
	if err := f.checkChange(p); err != nil {
		return err
	}
	if isDir {
		return f.client.RemoveDirectory(p)
	}
	return f.client.Remove(p)
}

func (f *sftpFS) Rename(ctx context.Context, from, to string) error {
	if err := f.checkChange(from, to); err != nil {
		return err
	}
	// Some servers overwrite on a plain rename.
	info, exists, err := f.destination(to)
	if err != nil {
		return err
	}
	if !exists {
		return f.client.Rename(from, to)
	}
	if !caseAlias(ctx, f, from, to) {
		if info.IsDir() {
			return destinationIsDirError()
		}
		return destinationExistsError()
	}
	// Only the spelling changes. OpenSSH's plain rename is link()+unlink(),
	// which fails on a case-insensitive disk.
	if _, ok := f.client.HasExtension("posix-rename@openssh.com"); ok {
		return f.client.PosixRename(from, to)
	}
	return f.client.Rename(from, to)
}

func (f *sftpFS) destination(p string) (os.FileInfo, bool, error) {
	info, err := f.client.Lstat(p)
	if errors.Is(err, os.ErrNotExist) {
		return nil, false, nil
	}
	if err != nil {
		return nil, false, fmt.Errorf("check destination: %w", err)
	}
	return info, true, nil
}

func (f *sftpFS) Replace(_ context.Context, from, to string) error {
	if err := f.checkChange(from, to); err != nil {
		return err
	}
	if _, ok := f.client.HasExtension("posix-rename@openssh.com"); ok {
		return f.client.PosixRename(from, to)
	}
	// Plain SFTP rename refuses to overwrite. Move the target aside instead of
	// removing it, so the old content survives until the new file is in place.
	info, exists, err := f.destination(to)
	if err != nil {
		return err
	}
	if !exists {
		return f.client.Rename(from, to)
	}
	if info.IsDir() {
		return destinationIsDirError()
	}
	if from == to {
		return nil
	}
	backup := hiddenSiblingPath(to, ".bak")
	if err := f.client.Rename(to, backup); err != nil {
		return fmt.Errorf("move existing file aside: %w", err)
	}
	if err := f.client.Rename(from, to); err != nil {
		if restoreErr := f.client.Rename(backup, to); restoreErr != nil {
			return fmt.Errorf("%w; the previous content of %q is kept in %q (restoring it failed: %v)", err, to, backup, restoreErr)
		}
		return err
	}
	// The new file is in place: a leftover backup is not a failed write.
	if err := f.client.Remove(backup); err != nil {
		slog.Warn("SFTP replace: could not remove the backup file", "path", backup, "error", err)
	}
	return nil
}

func (f *sftpFS) Open(_ context.Context, p string) (io.ReadCloser, int64, error) {
	if err := f.check(p); err != nil {
		return nil, 0, err
	}
	file, err := f.client.Open(p)
	if err != nil {
		return nil, 0, err
	}
	info, err := file.Stat()
	if err != nil {
		file.Close()
		return nil, 0, err
	}
	return file, info.Size(), nil
}

func (f *sftpFS) Create(_ context.Context, p string) (io.WriteCloser, error) {
	if err := f.checkChange(p); err != nil {
		return nil, err
	}
	file, err := f.client.Create(p)
	if err != nil {
		return nil, err // not a typed nil inside the interface
	}
	return file, nil
}

func (f *sftpFS) Close() error {
	f.once.Do(func() {
		if f.cleanup != nil {
			f.cleanup()
		}
	})
	return nil
}
