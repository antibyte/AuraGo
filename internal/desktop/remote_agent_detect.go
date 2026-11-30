package desktop

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"unicode/utf16"

	"github.com/pkg/sftp"
	"golang.org/x/crypto/ssh"
)

// Privilege levels reported by the remote agent probe.
const (
	agentPrivRoot         = "root"
	agentPrivSudoNoPasswd = "sudo_nopasswd"
	agentPrivSudoPassword = "sudo_password"
	agentPrivNoSudo       = "no_sudo"
	agentPrivUser         = "user"
	agentPrivAdmin        = "admin"
	agentPrivNotAdmin     = "not_admin"
)

const (
	remoteAgentLinuxInstallPath = "/usr/local/bin/aurago-remote"
	remoteAgentOutputCap        = 8 << 10
)

// remoteAgentHost is what the probe learns about an SSH device.
type remoteAgentHost struct {
	OS             string
	Arch           string
	Supported      bool
	Privilege      string
	StoredPassword bool
	Installed      bool
	// Windows: %TEMP% and %ProgramFiles% of the SSH user.
	WinTemp         string
	WinProgramFiles string
}

// ---- pure helpers ----

// parseUnameProbe parses the output of "uname -s; uname -m; id -u".
func parseUnameProbe(out string) (kernel, machine, uid string, ok bool) {
	var lines []string
	for _, l := range strings.Split(out, "\n") {
		if l = strings.TrimSpace(l); l != "" {
			lines = append(lines, l)
		}
	}
	if len(lines) < 3 {
		return "", "", "", false
	}
	return lines[0], lines[1], lines[2], true
}

func kernelIsWindows(kernel string) bool {
	k := strings.ToLower(strings.TrimSpace(kernel))
	for _, p := range []string{"mingw", "msys", "cygwin", "windows"} {
		if strings.HasPrefix(k, p) {
			return true
		}
	}
	return false
}

func normalizeAgentArch(machine string) (arch string, supported bool) {
	switch strings.ToLower(strings.TrimSpace(machine)) {
	case "x86_64", "amd64":
		return "amd64", true
	case "aarch64", "arm64":
		return "arm64", true
	}
	return strings.TrimSpace(machine), false
}

func normalizeWindowsArch(arch string) (string, bool) {
	switch strings.ToUpper(strings.TrimSpace(arch)) {
	case "AMD64", "X86_64":
		return "amd64", true
	case "ARM64":
		return "arm64", true
	}
	return strings.ToLower(strings.TrimSpace(arch)), false
}

// classifyUname maps uname output to a Go OS/arch pair. windows is true when the
// kernel name belongs to a Windows POSIX layer.
func classifyUname(kernel, machine string) (goos, goarch string, supported, windows bool) {
	if kernelIsWindows(kernel) {
		return "windows", "", false, true
	}
	arch, archOK := normalizeAgentArch(machine)
	switch strings.ToLower(strings.TrimSpace(kernel)) {
	case "linux":
		return "linux", arch, archOK, false
	case "darwin":
		return "darwin", arch, archOK, false
	}
	return strings.ToLower(strings.TrimSpace(kernel)), arch, false, false
}

// parseSudoProbe maps the output of the sudo check script to a privilege.
func parseSudoProbe(out string) string {
	last := ""
	for _, l := range strings.Split(out, "\n") {
		if l = strings.TrimSpace(l); l != "" {
			last = l
		}
	}
	switch last {
	case "nopasswd":
		return agentPrivSudoNoPasswd
	case "passwd":
		return agentPrivSudoPassword
	}
	return agentPrivNoSudo
}

const sudoProbeScript = `command -v sudo >/dev/null 2>&1 || { echo none; exit 0; }; sudo -n true >/dev/null 2>&1 && echo nopasswd || echo passwd`

// shQuote single-quotes s for a POSIX shell.
func shQuote(s string) string {
	return "'" + strings.ReplaceAll(s, "'", `'\''`) + "'"
}

// psQuote single-quotes s for PowerShell; every single-quote variant that
// PowerShell accepts is doubled.
func psQuote(s string) string {
	var b strings.Builder
	b.WriteByte('\'')
	for _, r := range s {
		switch r {
		case '\'', '\u2018', '\u2019', '\u201a', '\u201b':
			b.WriteRune(r)
			b.WriteRune(r)
		default:
			b.WriteRune(r)
		}
	}
	b.WriteByte('\'')
	return b.String()
}

// encodePowerShell wraps script as a command line that works under cmd.exe and
// PowerShell alike and needs no further quoting.
func encodePowerShell(script string) string {
	u := utf16.Encode([]rune(script))
	raw := make([]byte, 0, len(u)*2)
	for _, c := range u {
		raw = append(raw, byte(c), byte(c>>8))
	}
	return "powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand " + base64.StdEncoding.EncodeToString(raw)
}

var posixTempDirPattern = regexp.MustCompile(`^/[A-Za-z0-9._/+_-]+$`)

func validPosixTempDir(p string) bool {
	return posixTempDirPattern.MatchString(p) && !strings.Contains(p, "..")
}

var windowsPathPattern = regexp.MustCompile(`^[A-Za-z]:\\[^\x00-\x1f"<>|*?]*$`)

func validWindowsPath(p string) bool {
	return windowsPathPattern.MatchString(p) && !strings.Contains(p, "..")
}

// windowsToSFTPPath converts C:\a\b to the SFTP form /C:/a/b.
func windowsToSFTPPath(p string) string {
	p = strings.ReplaceAll(p, `\`, "/")
	if len(p) >= 2 && p[1] == ':' {
		return "/" + p
	}
	return p
}

// scrubSecrets replaces every non-empty secret in out with ***.
func scrubSecrets(out string, secrets ...string) string {
	for _, s := range secrets {
		if s != "" {
			out = strings.ReplaceAll(out, s, "***")
		}
	}
	return out
}

// secretIsPassword mirrors buildSSHConfig: a secret that parses as a private
// key is a key, everything else is used as a password.
func secretIsPassword(secret []byte) bool {
	_, err := ssh.ParsePrivateKey(secret)
	return err != nil
}

const windowsDetectScript = `$ProgressPreference='SilentlyContinue'
$a=$env:PROCESSOR_ARCHITEW6432
if (-not $a) { $a=$env:PROCESSOR_ARCHITECTURE }
$admin=([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
Write-Output ('AURAGO_ARCH=' + $a)
Write-Output ('AURAGO_ADMIN=' + $admin)
Write-Output ('AURAGO_TEMP=' + $env:TEMP)
Write-Output ('AURAGO_PF=' + $env:ProgramFiles)`

// parseWindowsDetect reads the AURAGO_* lines (other lines, such as CLIXML
// noise on stderr, are ignored).
func parseWindowsDetect(out string) (arch string, supported, admin bool, temp, programFiles string, ok bool) {
	vals := map[string]string{}
	for _, l := range strings.Split(out, "\n") {
		l = strings.TrimSpace(l)
		if k, v, found := strings.Cut(l, "="); found && strings.HasPrefix(k, "AURAGO_") {
			vals[k] = strings.TrimSpace(v)
		}
	}
	if vals["AURAGO_ARCH"] == "" || vals["AURAGO_PF"] == "" {
		return "", false, false, "", "", false
	}
	arch, supported = normalizeWindowsArch(vals["AURAGO_ARCH"])
	admin = strings.EqualFold(vals["AURAGO_ADMIN"], "true")
	return arch, supported, admin, vals["AURAGO_TEMP"], vals["AURAGO_PF"], true
}

// ---- transport ----

// agentOutputBuffer collects at most cap bytes and drops the rest.
type agentOutputBuffer struct {
	mu  sync.Mutex
	cap int
	buf []byte
}

func (c *agentOutputBuffer) Write(p []byte) (int, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if room := c.cap - len(c.buf); room > 0 {
		if len(p) < room {
			room = len(p)
		}
		c.buf = append(c.buf, p[:room]...)
	}
	return len(p), nil
}

func (c *agentOutputBuffer) String() string {
	c.mu.Lock()
	defer c.mu.Unlock()
	return string(c.buf)
}

// remoteAgentExec runs one command and returns its combined output (capped)
// and exit status. A non-zero exit is not an error; transport problems are.
func remoteAgentExec(ctx context.Context, client *ssh.Client, command string, stdin string) (string, int, error) {
	session, err := client.NewSession()
	if err != nil {
		return "", -1, err
	}
	defer session.Close()
	stop := context.AfterFunc(ctx, func() { _ = session.Close(); _ = client.Close() })
	defer stop()
	out := &agentOutputBuffer{cap: remoteAgentOutputCap}
	session.Stdout = out
	session.Stderr = out
	if stdin != "" {
		session.Stdin = strings.NewReader(stdin)
	}
	err = session.Run(command)
	if ctxErr := ctx.Err(); ctxErr != nil {
		return out.String(), -1, ctxErr
	}
	if err == nil {
		return out.String(), 0, nil
	}
	var exitErr *ssh.ExitError
	if errors.As(err, &exitErr) {
		return out.String(), exitErr.ExitStatus(), nil
	}
	return out.String(), -1, err
}

// inspectRemoteAgentHost detects OS, architecture, privilege and whether the
// agent is already installed.
func inspectRemoteAgentHost(ctx context.Context, client *ssh.Client, sc *sftp.Client, storedPassword bool) (remoteAgentHost, error) {
	host := remoteAgentHost{StoredPassword: storedPassword}

	out, exit, err := remoteAgentExec(ctx, client, "uname -s; uname -m; id -u", "")
	if err != nil {
		return host, err
	}
	kernel, machine, uid, ok := parseUnameProbe(out)
	if exit != 0 || !ok {
		return inspectWindowsHost(ctx, client, sc, host)
	}
	goos, goarch, supported, isWin := classifyUname(kernel, machine)
	if isWin {
		return inspectWindowsHost(ctx, client, sc, host)
	}
	host.OS, host.Arch, host.Supported = goos, goarch, supported
	switch goos {
	case "linux":
		if uid == "0" {
			host.Privilege = agentPrivRoot
		} else {
			sOut, _, err := remoteAgentExec(ctx, client, "sh -c "+shQuote(sudoProbeScript), "")
			if err != nil {
				return host, err
			}
			host.Privilege = parseSudoProbe(sOut)
		}
		_, statErr := sc.Stat(remoteAgentLinuxInstallPath)
		host.Installed = statErr == nil
	case "darwin":
		host.Privilege = agentPrivUser
		host.Installed = darwinInstalled(ctx, client, sc)
	}
	return host, nil
}

func darwinInstalled(ctx context.Context, client *ssh.Client, sc *sftp.Client) bool {
	home, err := sc.Getwd()
	if err != nil || home == "" || home == "/" {
		out, _, execErr := remoteAgentExec(ctx, client, `echo "$HOME"`, "")
		if execErr != nil {
			return false
		}
		home = strings.TrimSpace(out)
	}
	if !validPosixTempDir(home) {
		return false
	}
	_, err = sc.Stat(strings.TrimRight(home, "/") + "/Library/Application Support/AuraGo/aurago-remote")
	return err == nil
}

func inspectWindowsHost(ctx context.Context, client *ssh.Client, sc *sftp.Client, host remoteAgentHost) (remoteAgentHost, error) {
	out, _, err := remoteAgentExec(ctx, client, encodePowerShell(windowsDetectScript), "")
	if err != nil {
		return host, err
	}
	arch, supported, admin, temp, pf, ok := parseWindowsDetect(out)
	if !ok {
		return host, newFileAccessError(http.StatusBadGateway, "detect_failed", "the host operating system could not be detected over SSH")
	}
	host.OS, host.Arch, host.Supported = "windows", arch, supported
	host.WinTemp, host.WinProgramFiles = temp, pf
	if admin {
		host.Privilege = agentPrivAdmin
	} else {
		host.Privilege = agentPrivNotAdmin
	}
	if validWindowsPath(pf) {
		_, statErr := sc.Stat(windowsToSFTPPath(pf + `\AuraGo\aurago-remote.exe`))
		host.Installed = statErr == nil
	}
	return host, nil
}

func remoteAgentBinaryFile(goos, goarch string) string {
	ext := ""
	if goos == "windows" {
		ext = ".exe"
	}
	return fmt.Sprintf("aurago-remote_%s_%s%s", goos, goarch, ext)
}
