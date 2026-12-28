package virtualcomputers

import (
	"aurago/internal/config"
	"context"
	"fmt"
	"net"
	"net/url"
	"regexp"
	"strings"
	"time"
)

type CommandExecutor interface {
	Run(ctx context.Context, command string) (string, error)
}

type ScriptExecutor interface {
	RunScript(ctx context.Context, script string) (string, error)
}

type PreflightExecutor interface {
	Preflight(ctx context.Context) (string, error)
}

type SSHExecutor = CommandExecutor
type ScriptSSHExecutor = ScriptExecutor

const remotePreflightCommand = "printf 'HOST_OS='; uname -s | tr '[:upper:]' '[:lower:]'; printf 'ARCH='; uname -m; printf 'HAS_KVM='; test -e /dev/kvm && echo 1 || echo 0; . /etc/os-release 2>/dev/null; printf 'OS_ID=%s\\n' \"$ID\"; printf 'OS_VERSION=%s\\n' \"$VERSION_ID\"; printf 'RUNNING_IN_DOCKER='; if [ -f /.dockerenv ] || { [ -r /proc/self/cgroup ] && grep -qiE 'docker|containerd|kubepods' /proc/self/cgroup; }; then echo 1; else echo 0; fi; printf 'HAS_SYSTEMD='; if [ -d /run/systemd/system ] && command -v systemctl >/dev/null 2>&1; then echo 1; else echo 0; fi; printf 'HAS_SUDO_OR_ROOT='; if [ \"$(id -u)\" -eq 0 ] || sudo -n true >/dev/null 2>&1; then echo 1; else echo 0; fi; printf 'HAS_DOCKER='; if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then echo 1; else echo 0; fi"
const defaultBoringdURL = config.DefaultVirtualComputersBoringdURL

type SetupManager struct {
	Executor       CommandExecutor
	Token          string
	SudoPassword   string
	InstallOptions SetupInstallOptions
}

type PreflightResult struct {
	Supported bool              `json:"supported"`
	Checks    map[string]string `json:"checks"`
	Issues    []string          `json:"issues,omitempty"`
	Warnings  []string          `json:"warnings,omitempty"`
}

func (m SetupManager) Preflight(ctx context.Context) (PreflightResult, error) {
	if m.Executor == nil {
		return PreflightResult{}, fmt.Errorf("setup executor is not configured")
	}
	var out string
	var err error
	if preflight, ok := m.Executor.(PreflightExecutor); ok {
		out, err = preflight.Preflight(ctx)
	} else {
		out, err = m.Executor.Run(ctx, remotePreflightCommand)
	}
	if err != nil {
		return PreflightResult{}, err
	}
	result := ParsePreflightOutput(out)
	if m.InstallOptions.AllowVolumes {
		// Persistent storage is optional. Report invalid storage configuration to
		// the UI, but do not prevent repairing the core boringd installation.
		result.Warnings = append(result.Warnings, validateManagedStorage(m.InstallOptions)...)
		mode := NormalizeStorageMode(m.InstallOptions.StorageMode, m.InstallOptions.S3Endpoint)
		if mode == StorageModeManagedGarage && result.Checks["HAS_DOCKER"] != "1" {
			result.Warnings = append(result.Warnings,
				"Docker is required for managed Garage volume storage but is not available; core boringd can still be installed")
		}
	}
	return result, nil
}

func ParsePreflightOutput(out string) PreflightResult {
	checks := map[string]string{}
	for _, line := range strings.Split(out, "\n") {
		line = strings.TrimSpace(line)
		if line == "" || !strings.Contains(line, "=") {
			continue
		}
		parts := strings.SplitN(line, "=", 2)
		checks[strings.ToUpper(strings.TrimSpace(parts[0]))] = strings.TrimSpace(parts[1])
	}
	var issues []string
	if arch := checks["ARCH"]; arch != "" && arch != "x86_64" && arch != "amd64" && arch != "aarch64" && arch != "arm64" {
		issues = append(issues, "unsupported architecture: boring-computers setup currently expects x86_64/amd64 or aarch64/arm64")
	}
	if hostOS := strings.ToLower(checks["HOST_OS"]); hostOS != "" && hostOS != "linux" {
		issues = append(issues, "local boring-computers setup requires Linux; found "+hostOS)
	}
	if checks["HAS_KVM"] != "1" {
		issues = append(issues, "KVM is not available on the host")
	}
	if osID := strings.ToLower(checks["OS_ID"]); osID != "" && osID != "ubuntu" {
		issues = append(issues, "Ubuntu is required by the upstream setup script")
	}
	if checks["RUNNING_IN_DOCKER"] == "1" {
		issues = append(issues, "Docker container runtime is not supported for local boring-computers setup")
	}
	if hasSystemd := checks["HAS_SYSTEMD"]; hasSystemd != "" && hasSystemd != "1" {
		issues = append(issues, "systemd is required for local boring-computers setup")
	}
	if hasSudoOrRoot := checks["HAS_SUDO_OR_ROOT"]; hasSudoOrRoot != "" && hasSudoOrRoot != "1" {
		issues = append(issues, "root or passwordless sudo is required for local boring-computers setup")
	}
	return PreflightResult{
		Supported: len(issues) == 0,
		Checks:    checks,
		Issues:    issues,
	}
}

func (m SetupManager) Install(ctx context.Context) (SetupStatus, error) {
	if m.Executor == nil {
		return SetupStatus{}, fmt.Errorf("setup executor is not configured")
	}
	preflight, err := m.Preflight(ctx)
	if err != nil {
		return SetupStatus{}, err
	}
	if !preflight.Supported {
		return SetupStatus{Configured: false, Healthy: false, Message: strings.Join(preflight.Issues, "; "), Preflight: preflight}, nil
	}
	out, err := m.runInstall(ctx)
	if err != nil {
		detail := strings.TrimSpace(m.RedactInstallLog(out))
		msg := detail
		if msg == "" {
			msg = m.RedactInstallLog(err.Error())
		}
		installErr := fmt.Errorf("boring computers install failed: %w", err)
		if detail != "" {
			installErr = fmt.Errorf("boring computers install failed: %s: %w", detail, err)
		}
		return SetupStatus{Configured: false, Healthy: false, Message: msg, Preflight: preflight}, installErr
	}
	healthURL := boringdHealthURL(m.InstallOptions.BoringdURL)
	health, err := m.Executor.Run(ctx, "curl -fsS --max-time 8 "+shellQuote(healthURL))
	if err != nil {
		return SetupStatus{
			Configured:   true,
			Healthy:      false,
			Message:      strings.TrimSpace(m.RedactInstallLog(out + "\ncontrol-plane health check failed: " + err.Error())),
			Preflight:    preflight,
			ControlPlane: ComponentStatus{Configured: true, Healthy: false, Message: "boringd health check failed"},
			Management:   ComponentStatus{Configured: true, Healthy: false, Message: "management health was not checked"},
		}, nil
	}
	managementHealthURL := ManagementHealthURL(ManagementURL)
	managementHealth, err := m.Executor.Run(ctx, "curl -fsS --max-time 8 "+shellQuote(managementHealthURL))
	if err != nil {
		return SetupStatus{
			Configured:   true,
			Healthy:      false,
			Message:      strings.TrimSpace(m.RedactInstallLog(out + "\nmanagement health check failed: " + err.Error())),
			Preflight:    preflight,
			ControlPlane: ComponentStatus{Configured: true, Healthy: true},
			Management:   ComponentStatus{Configured: true, Healthy: false, Message: "management health check failed"},
			Storage:      m.storageStatusAfterInstall(ctx, out),
		}, nil
	}
	storage := m.storageStatusAfterInstall(ctx, out)
	workspaceAgent := ComponentStatus{Configured: true, Healthy: true, Message: "workspace verification skipped"}
	if m.InstallOptions.VerifyWorkspace {
		workspaceAgent = m.verifyWorkspaceAgent(ctx)
		if !workspaceAgent.Healthy {
			return SetupStatus{
				Configured: true, Healthy: false, Message: workspaceAgent.Message, Preflight: preflight,
				ControlPlane: ComponentStatus{Configured: true, Healthy: true},
				Management:   ComponentStatus{Configured: true, Healthy: true}, Storage: storage, WorkspaceAgent: workspaceAgent,
			}, nil
		}
	}
	return SetupStatus{
		Configured:     true,
		Healthy:        true,
		Message:        "boringd and management application installed and healthy: " + strings.TrimSpace(health) + " " + strings.TrimSpace(managementHealth),
		Preflight:      preflight,
		ControlPlane:   ComponentStatus{Configured: true, Healthy: true},
		Management:     ComponentStatus{Configured: true, Healthy: true},
		Storage:        storage,
		WorkspaceAgent: workspaceAgent,
	}, nil
}

func (m SetupManager) verifyWorkspaceAgent(ctx context.Context) ComponentStatus {
	client, err := NewClient(ClientConfig{BaseURL: m.InstallOptions.BoringdURL, Token: m.InstallOptions.Token, Timeout: 45 * time.Second})
	if err != nil {
		return ComponentStatus{Configured: true, Healthy: false, Message: "workspace compatibility could not be verified after Install / Repair"}
	}
	probeCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	status, err := client.WorkspaceCapabilities(probeCtx)
	cancel()
	if err != nil {
		return ComponentStatus{Configured: true, Message: "workspace compatibility could not be verified after Install / Repair"}
	}
	switch status.CompatibilityState() {
	case WorkspaceCompatibilityMismatch:
		return ComponentStatus{Configured: true, Message: "running boringd still reports an incompatible workspace protocol or asset fingerprint after Install / Repair"}
	case WorkspaceCompatibilityUnverified:
		return ComponentStatus{Configured: true, Message: "workspace compatibility could not be verified after Install / Repair"}
	}
	templates := []string{"python"}
	if !m.InstallOptions.SkipDesktop {
		templates = append(templates, "desktop")
	}
	for _, template := range templates {
		machine, err := client.LaunchMachine(ctx, LaunchMachineRequest{Template: template, TTLSeconds: 60, AllowInternet: m.InstallOptions.AllowInternet})
		if err != nil {
			return ComponentStatus{Configured: true, Healthy: false, Message: "workspace verification launch failed for " + template}
		}
		verificationFailure := func(message string) ComponentStatus {
			_ = client.DestroyMachine(context.Background(), machine.ID)
			return ComponentStatus{Configured: true, Healthy: false, Message: message}
		}
		transport := NewWebSocketWorkspaceTransport(client)
		verifyCtx, cancel := context.WithTimeout(ctx, 30*time.Second)
		capabilities, handshakeErr := WorkspaceHandshake(verifyCtx, transport, machine.ID, "")
		cancel()
		if handshakeErr != nil {
			return verificationFailure("workspace agent handshake failed for " + template)
		}
		if capabilities.ProtocolVersion != WorkspaceProtocolVersion {
			return verificationFailure("workspace agent protocol mismatch for " + template)
		}
		required := []string{"shell.exec", "job.pty", "file.workspace", "checkpoint.workspace_v2", "volume.legacy_import"}
		if template == "desktop" {
			required = append(required, "browser.headful", "desktop.control.v1", "desktop.native.v1")
		}
		for _, capability := range required {
			if !containsWorkspaceCapability(capabilities.Capabilities, capability) {
				return verificationFailure("workspace capability " + capability + " is missing for " + template)
			}
		}
		var shellResult workspaceExecRPCResult
		if err := transport.Call(ctx, machine.ID, "shell.exec", WorkspaceExecRequest{Command: "test \"$(id -u)\" = 0 && test -d /workspace && printf AURAGO_WORKSPACE_OK", TimeoutSeconds: 15}, &shellResult); err != nil || !strings.Contains(shellResult.Output, "AURAGO_WORKSPACE_OK") {
			return verificationFailure("workspace root shell verification failed for " + template)
		}
		if template == "desktop" {
			var nativeStatus struct {
				State string `json:"state"`
			}
			if err := transport.Call(ctx, machine.ID, "desktop.status", DesktopActionRequest{}, &nativeStatus); err != nil || nativeStatus.State != "ready" {
				return verificationFailure("workspace native desktop verification failed for desktop")
			}
			var browserResult BrowserActionResult
			if err := transport.Call(ctx, machine.ID, "browser.open", BrowserActionRequest{Operation: "open", URL: "about:blank", TimeoutMS: 20000}, &browserResult); err != nil || browserResult.Session.State != BrowserStateOpen {
				return verificationFailure("workspace headful browser verification failed for desktop")
			}
			_ = transport.Call(ctx, machine.ID, "browser.close", BrowserActionRequest{Operation: "close", SessionID: browserResult.Session.ID}, nil)
		}
		if err := client.DestroyMachine(context.Background(), machine.ID); err != nil {
			return ComponentStatus{Configured: true, Healthy: false, Message: "workspace verification cleanup failed for " + template}
		}
	}
	return ComponentStatus{Configured: true, Healthy: true, Message: "workspace agent verified for installed templates"}
}

// storageStatusAfterInstall derives additive storage health from install output and,
// when possible, a local HeadBucket check against effective credentials.
func (m SetupManager) storageStatusAfterInstall(ctx context.Context, installOut string) StorageStatus {
	opts := m.InstallOptions
	mode := NormalizeStorageMode(opts.StorageMode, opts.S3Endpoint)
	st := StorageStatus{Mode: mode}
	if !opts.AllowVolumes {
		st.Message = "volumes disabled"
		return st
	}
	st.Configured = strings.TrimSpace(opts.S3AccessKeyID) != "" && strings.TrimSpace(opts.S3SecretKey) != ""
	if mode == StorageModeManagedGarage {
		st.Configured = st.Configured && strings.TrimSpace(opts.GarageRPCSecret) != ""
		garageReady := strings.Contains(installOut, "managed Garage is ready") ||
			strings.Contains(installOut, "managed Garage already running with matching fingerprint and Vault key") ||
			strings.Contains(installOut, "Garage container is running with Vault key present")
		st.Running = garageReady
		if !garageReady {
			st.Healthy = false
			st.ErrorCode = "garage_unavailable"
			st.Message = "managed Garage was not ready; core install continued without volume S3"
			return st
		}
		// Local HeadBucket when install ran on this host; remote installs are verified via Admin storage test.
		if strings.EqualFold(strings.TrimSpace(opts.ControlPlaneMode), ControlPlaneLocalHost) ||
			strings.TrimSpace(opts.ControlPlaneMode) == "" && strings.TrimSpace(opts.ControlPlaneHost) == "" {
			if err := TestStorageConnection(ctx, StorageTestConfig{
				Endpoint: opts.S3Endpoint, Bucket: opts.S3Bucket, Region: opts.S3Region,
				AccessKeyID: opts.S3AccessKeyID, SecretKey: opts.S3SecretKey, UseSSL: opts.S3UseSSL,
			}); err != nil {
				st.Healthy = false
				st.Running = true
				st.ErrorCode = "storage_head_failed"
				st.Message = "Garage running but HeadBucket failed"
				return st
			}
		}
		st.Healthy = true
		st.Message = "managed Garage ready"
		return st
	}
	st.Message = "external_s3"
	return st
}

func (m SetupManager) RedactInstallLog(log string) string {
	return redactInstallLog(log, m.Token, m.SudoPassword, m.InstallOptions.Token, m.InstallOptions.AnthropicKey, m.InstallOptions.OpenRouterKey, m.InstallOptions.S3AccessKeyID, m.InstallOptions.S3SecretKey, m.InstallOptions.GarageRPCSecret)
}

func validateManagedStorage(opts SetupInstallOptions) []string {
	var issues []string
	mode := NormalizeStorageMode(opts.StorageMode, opts.S3Endpoint)
	if mode == StorageModeManagedGarage {
		if strings.TrimSpace(opts.S3AccessKeyID) == "" || strings.TrimSpace(opts.S3SecretKey) == "" {
			issues = append(issues, "managed Garage credentials are not ready yet; run Install/Repair to generate them")
		}
		if strings.TrimSpace(opts.GarageRPCSecret) == "" {
			issues = append(issues, "managed Garage RPC secret is not ready yet; run Install/Repair to generate it")
		}
		return issues
	}
	endpoint := strings.TrimSpace(opts.S3Endpoint)
	if endpoint == "" {
		issues = append(issues, "S3 endpoint is required when virtual computer volumes are enabled")
	} else if strings.Contains(endpoint, "://") {
		issues = append(issues, "S3 endpoint must be a host and optional port without a URL scheme")
	}
	if strings.TrimSpace(opts.S3Bucket) == "" {
		issues = append(issues, "S3 bucket is required when virtual computer volumes are enabled")
	}
	if strings.TrimSpace(opts.S3AccessKeyID) == "" {
		issues = append(issues, "S3 access key is required when virtual computer volumes are enabled")
	}
	if strings.TrimSpace(opts.S3SecretKey) == "" {
		issues = append(issues, "S3 secret key is required when virtual computer volumes are enabled")
	}
	return issues
}

func (m SetupManager) runInstall(ctx context.Context) (string, error) {
	script := m.installScript()
	if runner, ok := m.Executor.(ScriptExecutor); ok {
		return runner.RunScript(ctx, script)
	}
	return m.Executor.Run(ctx, heredocCommand("/tmp/aurago-boring-setup.sh", script))
}

func (m SetupManager) installScript() string {
	opts := m.InstallOptions
	installDir := strings.TrimSpace(opts.InstallDir)
	if installDir == "" {
		installDir = "/opt/boring"
	}
	token := strings.TrimSpace(opts.Token)
	if token == "" {
		token = strings.TrimSpace(m.Token)
	}
	opts.Token = token
	if strings.TrimSpace(opts.S3Bucket) == "" {
		opts.S3Bucket = "boring-volumes"
	}
	boringdAddr := boringdListenAddr(opts.BoringdURL)
	healthURL := boringdHealthURL(opts.BoringdURL)
	maxMachines := opts.MaxRunningMachines
	if maxMachines <= 0 {
		maxMachines = 20
	}
	// boringd sees managed requests as coming from AuraGo's tunnel address. Keep
	// its per-address guards aligned with the configured global capacity, while
	// allowing one full replacement cycle per minute without false throttling.
	createRatePerMinute := maxMachines * 2
	if createRatePerMinute < 8 {
		createRatePerMinute = 8
	}
	maxForks := opts.MaxForks
	if maxForks <= 0 {
		maxForks = 8
	}
	maxTemplates := 0
	if opts.AllowPublish {
		maxTemplates = 10
	}
	allowPersistent := "0"
	if opts.AllowPersistent {
		allowPersistent = "1"
	}
	guestNet := "0"
	if opts.AllowInternet {
		guestNet = "1"
	}
	skipDesktop := "0"
	if opts.SkipDesktop {
		skipDesktop = "1"
	}
	volumeQuotaMB := opts.VolumeQuotaMB
	if volumeQuotaMB <= 0 {
		volumeQuotaMB = defaultVolumeQuotaMB
	}
	volumeMaxTTL := opts.VolumeMaxTTLSeconds
	if volumeMaxTTL <= 0 {
		volumeMaxTTL = defaultVolumeMaxTTLSeconds
	}
	s3UseSSL := "0"
	if opts.S3UseSSL {
		s3UseSSL = "1"
	}

	script := fmt.Sprintf(`set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
export GIT_TERMINAL_PROMPT=0
export GCM_INTERACTIVE=never
INSTALL_DIR=%s
REPO_URL="https://github.com/michaelshimeles/boring-computers.git"
BORING_REVISION=%s
WORKSPACE_ASSET_FINGERPRINT=__AURAGO_WORKSPACE_ASSET_FINGERPRINT__
GO_VERSION="1.25.0"
BORING_TOKEN_VALUE=%s
BORING_ANTHROPIC_KEY_VALUE=%s
BORING_OPENROUTER_KEY_VALUE=%s
	BORING_S3_KEY_VALUE=%s
	BORING_S3_SECRET_VALUE=%s
	BORING_S3_ENDPOINT_VALUE=%s
	BORING_S3_BUCKET_VALUE=%s
	BORING_S3_REGION_VALUE=%s
	BORING_S3_SSL_VALUE=%s
	STORAGE_MODE_VALUE=%s
	BORING_ADDR_VALUE=%s
BORING_HEALTH_URL_VALUE=%s
BORING_MAX_VALUE=%d
BORING_PER_IP_MAX_VALUE=%d
BORING_CREATE_RATE_VALUE=%d
BORING_MAX_FORKS_VALUE=%d
BORING_MAX_TEMPLATES_VALUE=%d
BORING_VOLUME_QUOTA_MB_VALUE=%d
BORING_VOLUME_TTL_MAX_VALUE=%d
BORING_ALLOW_PERSISTENT_VALUE=%s
BORING_NET_VALUE=%s
SKIP_DESKTOP_VALUE=%s

log() { printf '[aurago-boring-setup] %%s\n' "$*"; }

case "$(uname -m)" in
	x86_64|amd64) GOARCH="amd64" ;;
	aarch64|arm64) GOARCH="arm64" ;;
	*) echo "unsupported architecture: $(uname -m)" >&2; exit 2 ;;
esac

. /etc/os-release
if [ "${ID:-}" != "ubuntu" ]; then
	echo "Ubuntu is required by upstream boring-computers setup; found ${ID:-unknown}" >&2
	exit 2
fi
if [ ! -e /dev/kvm ]; then
	echo "/dev/kvm is missing; enable hardware or nested virtualization" >&2
	exit 2
fi

log "installing host dependencies"
NEED_APT_UPDATE=0
for pkg in ca-certificates curl git rsync build-essential binutils; do
	if ! dpkg -l "${pkg}" 2>/dev/null | grep -qE "^ii"; then
		NEED_APT_UPDATE=1
		break
	fi
done
if [ "${NEED_APT_UPDATE}" = "1" ]; then
	apt-get update -y
	apt-get install -y ca-certificates curl git rsync build-essential binutils
else
	log "host dependencies already present"
fi

REPO_DIR="${INSTALL_DIR}/boring-computers"
mkdir -p "${INSTALL_DIR}" /root/infra /opt/boring/src
if [ -d "${REPO_DIR}/.git" ]; then
	log "updating boring-computers source"
	git -c http.version=HTTP/1.1 -C "${REPO_DIR}" fetch --depth=1 origin "${BORING_REVISION}"
else
	log "cloning boring-computers source"
	rm -rf "${REPO_DIR}"
	git -c http.version=HTTP/1.1 clone --filter=blob:none --no-checkout "${REPO_URL}" "${REPO_DIR}"
	git -c http.version=HTTP/1.1 -C "${REPO_DIR}" fetch --depth=1 origin "${BORING_REVISION}"
fi
git -C "${REPO_DIR}" checkout --detach "${BORING_REVISION}"

__AURAGO_WORKSPACE_PATCH_SNIPPET__

log "copying boring-computers infra"
cp "${REPO_DIR}"/infra/latitude/*.sh "${REPO_DIR}"/infra/latitude/*.service /root/infra/
cp "${REPO_DIR}"/infra/latitude/Caddyfile /root/infra/ 2>/dev/null || true
rsync -az --delete --exclude '*_test.go' "${REPO_DIR}/boringd/" /opt/boring/src/

log "ensuring Go ${GO_VERSION}"
if ! /usr/local/go/bin/go version 2>/dev/null | grep -q "go${GO_VERSION}"; then
	curl -fsSL "https://go.dev/dl/go${GO_VERSION}.linux-${GOARCH}.tar.gz" -o /tmp/go.tgz
	rm -rf /usr/local/go
	tar -C /usr/local -xzf /tmp/go.tgz
	rm -f /tmp/go.tgz
fi
/usr/local/go/bin/go version

__AURAGO_WORKSPACE_GUEST_SNIPPET__

ASSET_REVISION_FILE="/opt/boring/.aurago-assets-revision"
asset_is_secure_regular() {
	asset="$1"
	[ -f "${asset}" ] && [ ! -L "${asset}" ] && [ -s "${asset}" ] || return 1
	[ "$(stat -c '%%u' "${asset}" 2>/dev/null)" = "0" ] || return 1
	if find "${asset}" -maxdepth 0 -perm /022 -print -quit 2>/dev/null | grep -q .; then
		return 1
	fi
}
asset_is_host_elf() {
	asset_is_secure_regular "$1" || return 1
	machine="$(LC_ALL=C readelf -h "$1" 2>/dev/null | awk -F: '/Machine:/{gsub(/^[[:space:]]+/, "", $2); print $2; exit}')"
	case "${GOARCH}:${machine}" in
		amd64:*X86-64*|arm64:AArch64) return 0 ;;
		*) return 1 ;;
	esac
}
asset_is_ext4() {
	asset_is_secure_regular "$1" || return 1
	[ "$(stat -c '%%s' "$1" 2>/dev/null)" -ge 67108864 ] || return 1
	[ "$(od -An -tx1 -j 1080 -N 2 "$1" 2>/dev/null | tr -d '[:space:]')" = "53ef" ]
}
validate_runtime_assets() {
	asset_is_host_elf /opt/boring/bin/firecracker || return 1
	[ -x /opt/boring/bin/firecracker ] || return 1
	asset_is_host_elf /opt/boring/kernel/vmlinux || return 1
	asset_is_ext4 /opt/boring/rootfs/rootfs.ext4 || return 1
	asset_is_secure_regular /opt/boring/templates/python/snapshot_file || return 1
	asset_is_secure_regular /opt/boring/templates/python/mem_file || return 1
	asset_is_ext4 /opt/boring/templates/python/rootfs.ext4 || return 1
	if [ "${SKIP_DESKTOP_VALUE}" != "1" ]; then
		asset_is_ext4 /opt/boring/rootfs/desktop.ext4 || return 1
		[ ! /opt/boring/rootfs/rootfs.ext4 -ef /opt/boring/rootfs/desktop.ext4 ] || return 1
	fi
}
ASSETS_READY=1
validate_runtime_assets || ASSETS_READY=0
ASSET_REVISION="$(cat "${ASSET_REVISION_FILE}" 2>/dev/null || true)"
if [ "${ASSET_REVISION}" != "${WORKSPACE_ASSET_FINGERPRINT}" ] || ! asset_is_secure_regular "${ASSET_REVISION_FILE}"; then
	ASSETS_READY=0
fi

if [ "${ASSETS_READY}" = "1" ]; then
	log "reusing existing Firecracker assets"
else
	log "bootstrapping Firecracker assets"
	bash /root/infra/bootstrap.sh
	# The Python workspace agent must be alive before the memory snapshot is
	# taken. Injecting only into rootfs.ext4 after build-template.sh leaves the
	# restored VM without the respawn process that inittab started at boot.
	inject_workspace_agent /opt/boring/rootfs/rootfs.ext4 python
	bash /root/infra/build-template.sh python
	if [ "${SKIP_DESKTOP_VALUE}" = "1" ]; then
		log "skipping desktop image"
	else
		DESKTOP_CANDIDATE=/opt/boring/rootfs/desktop.ext4.candidate
		AURAGO_DESKTOP_IMAGE="${DESKTOP_CANDIDATE}" bash /root/infra/build-desktop-rootfs.sh
		inject_workspace_agent "${DESKTOP_CANDIDATE}" desktop
		bash "${WORKSPACE_AGENT_SRC}/verify-native-image.sh" "${DESKTOP_CANDIDATE}"
		mv -f "${DESKTOP_CANDIDATE}" /opt/boring/rootfs/desktop.ext4
	fi
	if ! validate_runtime_assets; then
		echo "Firecracker runtime asset validation failed after rebuild" >&2
		exit 1
	fi
	printf '%%s\n' "${WORKSPACE_ASSET_FINGERPRINT}" > "${ASSET_REVISION_FILE}"
	chmod 0644 "${ASSET_REVISION_FILE}"
fi

log "configuring guest networking"
install -m0755 /root/infra/net-setup.sh /opt/boring/bin/net-setup.sh
install -m0644 /root/infra/boring-net.service /etc/systemd/system/boring-net.service

	# Managed Garage (optional volumes). Failure must not abort core boringd install.
	GARAGE_OK=0
	__AURAGO_GARAGE_SNIPPET__

	log "building boringd"
	cd /opt/boring/src
	CGO_ENABLED=0 /usr/local/go/bin/go build -trimpath -ldflags="-s -w -X main.workspaceAssetFingerprint=${WORKSPACE_ASSET_FINGERPRINT}" -o /usr/local/bin/boringd .
	cp /root/infra/boringd.service /etc/systemd/system/boringd.service

# Require the bridge, DHCP/DNS and firewall to be ready on every host boot.
install -d -m0755 /etc/systemd/system/boringd.service.d
cat > /etc/systemd/system/boringd.service.d/aurago-network.conf <<'BORING_NETWORK_EOF'
[Unit]
Requires=boring-net.service
After=boring-net.service
BORING_NETWORK_EOF

# Ensure the service cleans up leftover empty child cgroups when it stops.
# Delegate=yes lets boringd manage its own cgroup subtree; systemd will not
# remove the service cgroup until it is empty. This ExecStopPost calls a small
# helper script that removes empty child directories so the service cgroup
# can be released even if jailer cgroups were not fully cleaned up upstream.
BORING_CG_CLEANUP="/opt/boring/bin/boringd-cg-cleanup.sh"
cat > "${BORING_CG_CLEANUP}" <<'CG_CLEANUP_EOF'
#!/bin/sh
# Remove empty child cgroups under boringd.service so the delegated service
# cgroup can be released by systemd.
cd /sys/fs/cgroup/system.slice/boringd.service 2>/dev/null || exit 0
# Controller files are virtual; the kernel allows rmdir only after tasks exit.
find . -depth -mindepth 1 -maxdepth 3 -type d -exec rmdir -- {} + 2>/dev/null || true
CG_CLEANUP_EOF
chmod +x "${BORING_CG_CLEANUP}"

	if ! grep -qx "ExecStopPost=-${BORING_CG_CLEANUP}" /etc/systemd/system/boringd.service; then
	# Avoid duplicate cleanup entries if the path is already referenced.
	if ! grep -q "ExecStopPost=.*/boringd-cg-cleanup.sh" /etc/systemd/system/boringd.service; then
		# Note: %%s is escaped for Go's fmt.Sprintf; the shell sees a percent-s placeholder.
		printf '\n[Service]\nExecStopPost=-%%s\n' "${BORING_CG_CLEANUP}" >> /etc/systemd/system/boringd.service
	fi
fi

log "writing boringd environment"
install -d -m0755 /etc/boring
umask 077
cat > /etc/boring/boringd.env <<EOF
BORING_ADDR=${BORING_ADDR_VALUE}
BORING_ALLOW_PERSISTENT=${BORING_ALLOW_PERSISTENT_VALUE}
BORING_JAILER=1
BORING_DESKTOP_POOL=0
BORING_NET=${BORING_NET_VALUE}
BORING_TOKEN=${BORING_TOKEN_VALUE}
BORING_ANTHROPIC_KEY=${BORING_ANTHROPIC_KEY_VALUE}
BORING_OPENROUTER_KEY=${BORING_OPENROUTER_KEY_VALUE}
BORING_MAX=${BORING_MAX_VALUE}
BORING_PER_IP_MAX=${BORING_PER_IP_MAX_VALUE}
BORING_CREATE_RATE=${BORING_CREATE_RATE_VALUE}
BORING_MAX_FORKS=${BORING_MAX_FORKS_VALUE}
BORING_MAX_TEMPLATES=${BORING_MAX_TEMPLATES_VALUE}
BORING_S3_KEY=${BORING_S3_KEY_VALUE}
BORING_S3_SECRET=${BORING_S3_SECRET_VALUE}
BORING_S3_ENDPOINT=${BORING_S3_ENDPOINT_VALUE}
BORING_S3_BUCKET=${BORING_S3_BUCKET_VALUE}
BORING_S3_REGION=${BORING_S3_REGION_VALUE}
BORING_S3_SSL=${BORING_S3_SSL_VALUE}
BORING_VOLUME_QUOTA_MB=${BORING_VOLUME_QUOTA_MB_VALUE}
BORING_VOLUME_TTL_MAX=${BORING_VOLUME_TTL_MAX_VALUE}
EOF

log "starting boringd"
systemctl daemon-reload
systemctl enable boring-net.service
systemctl enable boringd

# Stop any previous boringd instance explicitly and wait for its cgroup to drain.
# With Delegate=yes, systemd only removes the service cgroup when it is empty;
# leftover jailer child cgroups from previous runs would otherwise accumulate
# across restarts and eventually exhaust the global cgroup limit.
log "stopping any previous boringd instance"
systemctl stop boringd
BORING_CG="/sys/fs/cgroup/system.slice/boringd.service"
if [ -d "${BORING_CG}" ]; then
	for _ in $(seq 1 30); do
		if [ ! -s "${BORING_CG}/cgroup.procs" ]; then
			# No processes left in the main cgroup; attempt to remove empty child cgroups.
			find "${BORING_CG}" -depth -mindepth 1 -maxdepth 3 -type d -exec rmdir -- {} + 2>/dev/null || true
			break
		fi
		sleep 1
	done
	find "${BORING_CG}" -depth -mindepth 1 -maxdepth 3 -type d -exec rmdir -- {} + 2>/dev/null || true
fi

log "starting guest networking"
systemctl restart boring-net.service
log "starting fresh boringd instance"
systemctl start boringd
log "waiting for boringd health"
BORING_HEALTHY=0
for attempt in $(seq 1 30); do
	if systemctl is-active --quiet boringd && curl -fsS --max-time 2 "${BORING_HEALTH_URL_VALUE}" >/dev/null 2>&1; then
		BORING_HEALTHY=1
		break
	fi
	sleep 1
done
if [ "${BORING_HEALTHY}" != "1" ]; then
	systemctl status boringd --no-pager 2>&1 || true
	echo "boringd did not become healthy at ${BORING_HEALTH_URL_VALUE} within 30 seconds" >&2
	exit 1
fi
	curl -fsS --max-time 8 "${BORING_HEALTH_URL_VALUE}"
`, shellQuote(installDir), shellQuote(PinnedUpstreamRevision), shellQuote(envLine(token)), shellQuote(envLine(opts.AnthropicKey)), shellQuote(envLine(opts.OpenRouterKey)), shellQuote(envLine(opts.S3AccessKeyID)), shellQuote(envLine(opts.S3SecretKey)), shellQuote(envLine(opts.S3Endpoint)), shellQuote(envLine(opts.S3Bucket)), shellQuote(envLine(opts.S3Region)), shellQuote(s3UseSSL), shellQuote(envLine(NormalizeStorageMode(opts.StorageMode, opts.S3Endpoint))), shellQuote(boringdAddr), shellQuote(healthURL), maxMachines, maxMachines, createRatePerMinute, maxForks, maxTemplates, volumeQuotaMB, volumeMaxTTL, allowPersistent, guestNet, skipDesktop)
	script = strings.Replace(script, "__AURAGO_WORKSPACE_ASSET_FINGERPRINT__", shellQuote(WorkspaceAssetFingerprint()), 1)
	script = strings.Replace(script, "__AURAGO_WORKSPACE_PATCH_SNIPPET__", workspacePatchInstallSnippet(), 1)
	script = strings.Replace(script, "__AURAGO_WORKSPACE_GUEST_SNIPPET__", workspaceGuestInstallSnippet(), 1)
	// Inject garage ensure fragment (may blank S3 projection on failure via GARAGE_OK).
	script = strings.Replace(script, "__AURAGO_GARAGE_SNIPPET__", garageEnsureSnippet(opts), 1)
	// When managed garage is not OK, rewrite projected S3 values to empty in the generated env block.
	// Gate on STORAGE_MODE_VALUE only — never on endpoint heuristics (external S3 may also use loopback).
	script = strings.Replace(script, `log "writing boringd environment"
install -d -m0755 /etc/boring
umask 077
cat > /etc/boring/boringd.env <<EOF
BORING_ADDR=${BORING_ADDR_VALUE}`, `log "writing boringd environment"
install -d -m0755 /etc/boring
umask 077
if [ "${STORAGE_MODE_VALUE}" = "managed_garage" ] && [ "${GARAGE_OK:-0}" != "1" ]; then
	BORING_S3_KEY_VALUE=""
	BORING_S3_SECRET_VALUE=""
	BORING_S3_ENDPOINT_VALUE=""
	BORING_S3_BUCKET_VALUE=""
	BORING_S3_REGION_VALUE=""
	BORING_S3_SSL_VALUE="0"
	log "omitting managed S3 projection because Garage is not healthy"
fi
cat > /etc/boring/boringd.env <<EOF
BORING_ADDR=${BORING_ADDR_VALUE}`, 1)
	return script + managementInstallScript(opts)
}

func boringdListenAddr(rawURL string) string {
	parsed, ok := parseBoringdURL(rawURL)
	if !ok {
		parsed, _ = url.Parse(defaultBoringdURL)
	}
	port := parsed.Port()
	if port == "" {
		switch parsed.Scheme {
		case "https":
			port = "443"
		case "http":
			port = "80"
		default:
			port = "8080"
		}
	}
	return net.JoinHostPort("127.0.0.1", port)
}

func boringdHealthURL(rawURL string) string {
	parsed, ok := parseBoringdURL(rawURL)
	if !ok {
		parsed, _ = url.Parse(defaultBoringdURL)
	}
	parsed.Path = strings.TrimRight(parsed.Path, "/") + "/healthz"
	parsed.RawQuery = ""
	parsed.Fragment = ""
	return parsed.String()
}

func parseBoringdURL(rawURL string) (*url.URL, bool) {
	rawURL = strings.TrimSpace(rawURL)
	if rawURL == "" {
		rawURL = defaultBoringdURL
	}
	parsed, err := url.Parse(rawURL)
	if err != nil || parsed.Scheme == "" || parsed.Host == "" {
		return nil, false
	}
	return parsed, true
}

func heredocCommand(path, script string) string {
	return "cat > " + shellQuote(path) + " <<'AURAGO_BORING_SETUP'\n" + script + "\nAURAGO_BORING_SETUP\nif [ \"$(id -u)\" -eq 0 ]; then bash " + shellQuote(path) + "; else sudo -n bash " + shellQuote(path) + "; fi"
}

func shellQuote(v string) string {
	return "'" + strings.ReplaceAll(v, "'", "'\"'\"'") + "'"
}

func envLine(v string) string {
	v = strings.ReplaceAll(v, "\r", "")
	v = strings.ReplaceAll(v, "\n", "")
	return strings.TrimSpace(v)
}

var installSecretPatterns = []*regexp.Regexp{
	regexp.MustCompile(`(?i)(BORING_TOKEN=)([^\s]+)`),
	regexp.MustCompile(`(?i)(ANTHROPIC_API_KEY=)([^\s]+)`),
	regexp.MustCompile(`(?i)(OPENROUTER_API_KEY=)([^\s]+)`),
	regexp.MustCompile(`(?i)(AWS_ACCESS_KEY_ID=)([^\s]+)`),
	regexp.MustCompile(`(?i)(AWS_SECRET_ACCESS_KEY=)([^\s]+)`),
	regexp.MustCompile(`(?i)(BORING_S3_KEY=)([^\s]+)`),
	regexp.MustCompile(`(?i)(BORING_S3_SECRET=)([^\s]+)`),
	regexp.MustCompile(`(?i)(GARAGE_AK=)([^\s]+)`),
	regexp.MustCompile(`(?i)(GARAGE_SK=)([^\s]+)`),
	regexp.MustCompile(`(?i)(GARAGE_RPC=)([^\s]+)`),
}

func redactInstallLog(log string, secrets ...string) string {
	out := redactSecrets(log, secrets...)
	for _, pattern := range installSecretPatterns {
		out = pattern.ReplaceAllString(out, "${1}<redacted>")
	}
	return out
}
