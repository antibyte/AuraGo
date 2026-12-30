package virtualcomputers

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"reflect"
	"runtime"
	"strings"
	"testing"
)

type fakeSSHExecutor struct {
	output  string
	err     error
	runs    []string
	scripts []string
}

type failingSetupExecutor struct{}

func (failingSetupExecutor) Run(context.Context, string) (string, error) {
	return "HOST_OS=linux\nARCH=amd64\nHAS_KVM=1\nOS_ID=ubuntu\nRUNNING_IN_DOCKER=0\nHAS_SYSTEMD=1\nHAS_SUDO_OR_ROOT=1\n", nil
}

func (failingSetupExecutor) RunScript(context.Context, string) (string, error) {
	return "[aurago-boring-setup] cloning source\nfatal: clone failed\nBORING_TOKEN=super-secret", errors.New("exit status 128")
}

func (f *fakeSSHExecutor) Run(ctx context.Context, command string) (string, error) {
	f.runs = append(f.runs, command)
	return f.output, f.err
}

func (f *fakeSSHExecutor) RunScript(ctx context.Context, script string) (string, error) {
	f.scripts = append(f.scripts, script)
	return "[setup] ok", nil
}

func TestSetupPreflightParsesUnsupportedHost(t *testing.T) {
	executor := &fakeSSHExecutor{output: "ARCH=riscv64\nHAS_KVM=0\nOS_ID=debian\n"}
	manager := SetupManager{Executor: executor}
	result, err := manager.Preflight(context.Background())
	if err != nil {
		t.Fatalf("Preflight: %v", err)
	}
	if result.Supported {
		t.Fatal("expected unsupported result")
	}
	want := []string{"unsupported architecture", "KVM is not available", "Ubuntu is required"}
	for _, part := range want {
		if !strings.Contains(strings.Join(result.Issues, "; "), part) {
			t.Fatalf("issues %v missing %q", result.Issues, part)
		}
	}
}

func TestSetupPreflightAllowsArm64UbuntuKVM(t *testing.T) {
	executor := &fakeSSHExecutor{output: "ARCH=aarch64\nHAS_KVM=1\nOS_ID=ubuntu\n"}
	manager := SetupManager{Executor: executor}
	result, err := manager.Preflight(context.Background())
	if err != nil {
		t.Fatalf("Preflight: %v", err)
	}
	if !result.Supported {
		t.Fatalf("expected supported result, got issues=%v", result.Issues)
	}
}

func TestSetupPreflightSSHFallbackRequestsFullHostMetadata(t *testing.T) {
	executor := &fakeSSHExecutor{output: "HOST_OS=linux\nARCH=x86_64\nHAS_KVM=1\nOS_ID=ubuntu\nRUNNING_IN_DOCKER=0\nHAS_SYSTEMD=1\nHAS_SUDO_OR_ROOT=1\n"}
	manager := SetupManager{Executor: executor}
	result, err := manager.Preflight(context.Background())
	if err != nil {
		t.Fatalf("Preflight: %v", err)
	}
	if !result.Supported {
		t.Fatalf("expected supported result, got issues=%v", result.Issues)
	}
	if len(executor.runs) != 1 {
		t.Fatalf("expected one fallback command, got %d", len(executor.runs))
	}
	command := executor.runs[0]
	for _, want := range []string{"HOST_OS", "RUNNING_IN_DOCKER", "HAS_SYSTEMD", "HAS_SUDO_OR_ROOT"} {
		if !strings.Contains(command, want) {
			t.Fatalf("fallback preflight command missing %q: %s", want, command)
		}
	}
}

func TestSetupInstallRunsScriptAndHealthCheck(t *testing.T) {
	executor := &fakeSSHExecutor{output: "ARCH=x86_64\nHAS_KVM=1\nOS_ID=ubuntu\n"}
	manager := SetupManager{
		Executor: executor,
		InstallOptions: SetupInstallOptions{
			InstallDir:         "/opt/boring-test",
			Token:              "boring-secret",
			MaxRunningMachines: 3,
			MaxForks:           2,
			AllowInternet:      true,
			AllowPersistent:    false,
			AllowPublish:       false,
			SkipDesktop:        true,
		},
	}
	status, err := manager.Install(context.Background())
	if err != nil {
		t.Fatalf("Install: %v status=%+v", err, status)
	}
	if !status.Configured || !status.Healthy {
		t.Fatalf("status = %+v", status)
	}
	if !status.ControlPlane.Healthy || !status.Management.Healthy {
		t.Fatalf("component status = %+v", status)
	}
	if len(executor.scripts) != 1 {
		t.Fatalf("expected one install script, got %d", len(executor.scripts))
	}
	script := executor.scripts[0]
	for _, want := range []string{"BORING_ADDR_VALUE='127.0.0.1:18082'", "BORING_ADDR=${BORING_ADDR_VALUE}", "BORING_MAX_VALUE=3", "BORING_MAX_FORKS_VALUE=2", "SKIP_DESKTOP_VALUE=1", PinnedUpstreamRevision, "boring-web.service", "export GIT_TERMINAL_PROMPT=0", `git -c http.version=HTTP/1.1 clone`, `git -c http.version=HTTP/1.1 -C "${REPO_DIR}" fetch`} {
		if !strings.Contains(script, want) {
			t.Fatalf("install script missing %q", want)
		}
	}
	if len(executor.runs) != 3 {
		t.Fatalf("expected preflight and two component healthcheck commands, got %d", len(executor.runs))
	}
	if !strings.Contains(executor.runs[1], "healthz") {
		t.Fatalf("healthcheck command not run: %v", executor.runs)
	}
	if !strings.Contains(executor.runs[2], "/boring-computers/") {
		t.Fatalf("management healthcheck command not run: %v", executor.runs)
	}
}

func TestSetupInstallRejectsIncompatibleRunningWorkspace(t *testing.T) {
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet || r.URL.Path != "/v1/workspace/capabilities" {
			t.Errorf("unexpected verification request: %s %s", r.Method, r.URL.Path)
			http.NotFound(w, r)
			return
		}
		_ = json.NewEncoder(w).Encode(WorkspaceControlPlaneStatus{ProtocolVersion: WorkspaceProtocolVersion, AssetFingerprint: strings.Repeat("a", 64)})
	}))
	t.Cleanup(upstream.Close)
	manager := SetupManager{
		Executor:       &fakeSSHExecutor{output: "ARCH=x86_64\nHAS_KVM=1\nOS_ID=ubuntu\n"},
		InstallOptions: SetupInstallOptions{BoringdURL: upstream.URL, VerifyWorkspace: true},
	}
	status, err := manager.Install(context.Background())
	if err != nil || status.Healthy || status.WorkspaceAgent.Healthy || !strings.Contains(status.Message, "incompatible workspace protocol or asset fingerprint") {
		t.Fatalf("install status = %+v, error = %v", status, err)
	}
}

func TestSetupVerifyWorkspaceAgentSeparatesUnverifiedFromIncompatible(t *testing.T) {
	responseStatus := http.StatusOK
	responseBody := "{}"
	var calls int
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet || r.URL.Path != "/v1/workspace/capabilities" {
			t.Errorf("unexpected verification request: %s %s", r.Method, r.URL.Path)
			http.NotFound(w, r)
			return
		}
		calls++
		w.WriteHeader(responseStatus)
		_, _ = w.Write([]byte(responseBody))
	}))
	t.Cleanup(upstream.Close)
	manager := SetupManager{InstallOptions: SetupInstallOptions{BoringdURL: upstream.URL}}
	for _, tc := range []struct {
		name             string
		status           int
		body             string
		wantMessage      string
		wantNoLeakDetail string
	}{
		{name: "temporary probe failure", status: http.StatusBadGateway, body: `{"error":"private synthetic control-plane detail"}`, wantMessage: "workspace compatibility could not be verified", wantNoLeakDetail: "private synthetic control-plane detail"},
		{name: "incomplete response", status: http.StatusOK, body: `{}`, wantMessage: "workspace compatibility could not be verified"},
		{name: "confirmed protocol mismatch", status: http.StatusOK, body: `{"protocol_version":"aurago.workspace.v0","asset_fingerprint":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}`, wantMessage: "incompatible workspace protocol or asset fingerprint"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			responseStatus, responseBody = tc.status, tc.body
			before := calls
			status := manager.verifyWorkspaceAgent(context.Background())
			leaked := tc.wantNoLeakDetail != "" && strings.Contains(status.Message, tc.wantNoLeakDetail)
			if !status.Configured || status.Healthy || !strings.Contains(status.Message, tc.wantMessage) || leaked || calls != before+1 {
				t.Fatalf("verification status=%+v calls=%d want one synthetic probe", status, calls-before)
			}
		})
	}
}

func TestSetupInstallAlignsRateLimitsWithManagedCapacity(t *testing.T) {
	manager := SetupManager{InstallOptions: SetupInstallOptions{MaxRunningMachines: 20}}
	script := manager.installScript()

	for _, want := range []string{
		"BORING_PER_IP_MAX_VALUE=20",
		"BORING_CREATE_RATE_VALUE=40",
		"BORING_PER_IP_MAX=${BORING_PER_IP_MAX_VALUE}",
		"BORING_CREATE_RATE=${BORING_CREATE_RATE_VALUE}",
	} {
		if !strings.Contains(script, want) {
			t.Fatalf("install script missing %q", want)
		}
	}
}

func TestSetupInstallKeepsMachinesOnDemandAndRemovesEmptyCgroups(t *testing.T) {
	for _, skipDesktop := range []bool{false, true} {
		script := (SetupManager{InstallOptions: SetupInstallOptions{SkipDesktop: skipDesktop}}).installScript()
		if strings.Count(script, "BORING_DESKTOP_POOL=0\n") != 1 {
			t.Fatal("managed machines must start on demand, including hosts with desktop images")
		}
		if strings.Contains(script, "-empty -delete") || strings.Count(script, "-depth -mindepth 1 -maxdepth 3 -type d -exec rmdir -- {} +") != 3 {
			t.Fatal("cgroup cleanup must use child-first rmdir: virtual controller files prevent find -empty")
		}
	}
}

func TestSetupInstallRequiresGuestNetworking(t *testing.T) {
	script := (SetupManager{}).installScript()
	for _, required := range []string{
		"install -m0644 /root/infra/boring-net.service /etc/systemd/system/boring-net.service\n",
		"cat > /etc/systemd/system/boringd.service.d/aurago-network.conf <<'BORING_NETWORK_EOF'\n[Unit]\nRequires=boring-net.service\nAfter=boring-net.service\nBORING_NETWORK_EOF\n",
		"\nsystemctl enable boring-net.service\n",
	} {
		if !strings.Contains(script, required) {
			t.Fatalf("managed service must require guest networking: missing %q", required)
		}
	}
	start := strings.Index(script, `log "stopping any previous boringd instance"`)
	end := strings.Index(script, `log "waiting for boringd health"`)
	if start < 0 || end <= start {
		t.Fatal("the daemon must be restarted before boringd health verification")
	}
	restart := strings.Replace(script[start:end], `BORING_CG="/sys/fs/cgroup/system.slice/boringd.service"`, `BORING_CG=""`, 1)

	bash, err := exec.LookPath("bash")
	if err != nil {
		t.Skip("bash is unavailable")
	}
	for _, tc := range []struct {
		name          string
		failingAction string
		wantOutput    string
	}{
		{"ready", "", "stop boringd\nrestart boring-net.service\nstart boringd\n"},
		{"stop failed", "stop boringd", "stop boringd\n"},
		{"network failed", "restart boring-net.service", "stop boringd\nrestart boring-net.service\n"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			command := exec.Command(bash, "-s", "--", tc.failingAction)
			command.Stdin = strings.NewReader(`set -euo pipefail
failing_action="$1"
log() { :; }
systemctl() {
  printf '%s\n' "$*"
  [ "$*" != "$failing_action" ]
}
` + restart)
			output, err := command.CombinedOutput()
			if (err != nil) != (tc.failingAction != "") {
				t.Fatalf("unexpected setup result: %v\n%s", err, output)
			}
			if string(output) != tc.wantOutput {
				t.Fatalf("service startup = %q, want %q", output, tc.wantOutput)
			}
		})
	}
}

func TestSetupRepairReusesAssetsAndWaitsForBoringdHealth(t *testing.T) {
	script := (SetupManager{}).installScript()

	for _, want := range []string{
		`ASSET_REVISION_FILE="/opt/boring/.aurago-assets-revision"`,
		`asset_is_secure_regular()`,
		`asset_is_host_elf()`,
		`asset_is_ext4()`,
		`validate_runtime_assets || ASSETS_READY=0`,
		`Firecracker runtime asset validation failed after rebuild`,
		`log "reusing existing Firecracker assets"`,
		`for attempt in $(seq 1 30); do`,
		`systemctl is-active --quiet boringd`,
		`boringd did not become healthy at ${BORING_HEALTH_URL_VALUE} within 30 seconds`,
	} {
		if !strings.Contains(script, want) {
			t.Fatalf("install script missing %q", want)
		}
	}
	if strings.Contains(script, "bash /root/infra/build-rootfs.sh") {
		t.Fatal("install script must not rebuild the base rootfs twice; bootstrap already builds it")
	}
	if strings.Contains(script, "sleep 2\nsystemctl is-active boringd") {
		t.Fatal("install script must not fail while boringd is still activating")
	}
	inject := strings.Index(script, "inject_workspace_agent /opt/boring/rootfs/rootfs.ext4 python")
	snapshot := strings.Index(script, "bash /root/infra/build-template.sh python")
	if inject < 0 || snapshot < 0 || inject > snapshot {
		t.Fatal("Python guest agent must be injected before the fast-start snapshot is built")
	}
	marker := strings.Index(script, `printf '%s\n' "${WORKSPACE_ASSET_FINGERPRINT}" > "${ASSET_REVISION_FILE}"`)
	if marker < snapshot {
		t.Fatal("workspace asset fingerprint must be written only after snapshot construction")
	}
}

func TestSetupInstallScriptParsesAsBash(t *testing.T) {
	bash, err := exec.LookPath("bash")
	if err != nil {
		t.Skip("bash is unavailable")
	}
	command := exec.Command(bash, "-n")
	command.Stdin = strings.NewReader((SetupManager{}).installScript())
	if output, err := command.CombinedOutput(); err != nil {
		t.Fatalf("generated install script is invalid bash: %v\n%s", err, output)
	}
}

func TestSetupInstallUsesConfiguredBoringdURL(t *testing.T) {
	executor := &fakeSSHExecutor{output: "ARCH=x86_64\nHAS_KVM=1\nOS_ID=ubuntu\n"}
	manager := SetupManager{
		Executor: executor,
		InstallOptions: SetupInstallOptions{
			BoringdURL: "http://127.0.0.1:18080",
			Token:      "boring-secret",
		},
	}
	status, err := manager.Install(context.Background())
	if err != nil {
		t.Fatalf("Install: %v status=%+v", err, status)
	}
	if len(executor.scripts) != 1 {
		t.Fatalf("expected one install script, got %d", len(executor.scripts))
	}
	script := executor.scripts[0]
	for _, want := range []string{"BORING_ADDR_VALUE='127.0.0.1:18080'", "BORING_ADDR=${BORING_ADDR_VALUE}", "http://127.0.0.1:18080/healthz"} {
		if !strings.Contains(script, want) {
			t.Fatalf("install script missing %q", want)
		}
	}
	if len(executor.runs) != 3 {
		t.Fatalf("expected preflight and two component healthcheck commands, got %d", len(executor.runs))
	}
	if !strings.Contains(executor.runs[1], "http://127.0.0.1:18080/healthz") {
		t.Fatalf("healthcheck command uses wrong URL: %v", executor.runs)
	}
}

func TestSetupInstallUsesManagerTokenForManagementFallback(t *testing.T) {
	manager := SetupManager{Token: "manager-token"}
	script := manager.installScript()
	managementStart := strings.LastIndex(script, "installing Boring Computers management web application")
	if managementStart < 0 {
		t.Fatal("management installation section is missing")
	}
	if !strings.Contains(script[managementStart:], "BORING_TOKEN_VALUE='manager-token'") {
		t.Fatal("management installation did not inherit SetupManager.Token")
	}
}

func TestSetupInstallLogRedactsSecrets(t *testing.T) {
	manager := SetupManager{}
	log := manager.RedactInstallLog("export BORING_TOKEN=super-secret\nANTHROPIC_API_KEY=abc\nok")
	for _, leaked := range []string{"super-secret", "abc"} {
		if strings.Contains(log, leaked) {
			t.Fatalf("redacted log leaked %q: %s", leaked, log)
		}
	}
	if !strings.Contains(log, "<redacted>") {
		t.Fatalf("redacted log should contain marker: %s", log)
	}
}

func TestSetupManagerRedactsSudoPassword(t *testing.T) {
	manager := SetupManager{SudoPassword: "vault-sudo-secret"}
	log := manager.RedactInstallLog("sudo failed for vault-sudo-secret")
	if strings.Contains(log, "vault-sudo-secret") {
		t.Fatalf("redacted log leaked sudo password: %s", log)
	}
}

func TestSetupInstallConfiguresManagedVolumeStorage(t *testing.T) {
	manager := SetupManager{InstallOptions: SetupInstallOptions{
		AllowVolumes: true,
		S3Endpoint:   "minio.internal:9000", S3Bucket: "boring-test", S3Region: "eu-central-1", S3UseSSL: true,
		S3AccessKeyID: "storage-access", S3SecretKey: "storage-secret",
	}}
	script := manager.installScript()
	for _, want := range []string{
		"BORING_S3_ENDPOINT=${BORING_S3_ENDPOINT_VALUE}",
		"BORING_S3_KEY=${BORING_S3_KEY_VALUE}",
		"BORING_S3_SECRET=${BORING_S3_SECRET_VALUE}",
		"BORING_S3_BUCKET=${BORING_S3_BUCKET_VALUE}",
		"BORING_S3_REGION=${BORING_S3_REGION_VALUE}",
		"BORING_S3_SSL=${BORING_S3_SSL_VALUE}",
	} {
		if !strings.Contains(script, want) {
			t.Fatalf("install script missing %q", want)
		}
	}
	redacted := manager.RedactInstallLog("storage-access storage-secret")
	if strings.Contains(redacted, "storage-access") || strings.Contains(redacted, "storage-secret") {
		t.Fatalf("storage credentials leaked after redaction: %s", redacted)
	}
}

func TestSetupInstallUsesBoringdS3SSLFlagContract(t *testing.T) {
	for _, tc := range []struct {
		name   string
		useSSL bool
		want   string
	}{
		{name: "enabled", useSSL: true, want: "BORING_S3_SSL_VALUE='1'"},
		{name: "disabled", useSSL: false, want: "BORING_S3_SSL_VALUE='0'"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			manager := SetupManager{InstallOptions: SetupInstallOptions{S3UseSSL: tc.useSSL}}
			script := manager.installScript()
			if !strings.Contains(script, tc.want) {
				t.Fatalf("install script missing %q", tc.want)
			}
		})
	}
}

func TestSetupPreflightReportsMissingManagedVolumeStorage(t *testing.T) {
	manager := SetupManager{
		Executor: &fakeSSHExecutor{output: "HOST_OS=linux\nARCH=amd64\nHAS_KVM=1\nOS_ID=ubuntu\nRUNNING_IN_DOCKER=0\nHAS_SYSTEMD=1\nHAS_SUDO_OR_ROOT=1\n"},
		InstallOptions: SetupInstallOptions{
			AllowVolumes: true, StorageMode: StorageModeExternalS3, S3Bucket: "boring-volumes",
		},
	}
	result, err := manager.Preflight(context.Background())
	if err != nil {
		t.Fatalf("Preflight: %v", err)
	}
	if !result.Supported || !strings.Contains(strings.Join(result.Warnings, " "), "S3 endpoint") || !strings.Contains(strings.Join(result.Warnings, " "), "access key") {
		t.Fatalf("preflight result = %+v", result)
	}
}

func TestSetupPreflightReportsMissingDockerForManagedGarage(t *testing.T) {
	manager := SetupManager{
		Executor: &fakeSSHExecutor{output: "HOST_OS=linux\nARCH=amd64\nHAS_KVM=1\nOS_ID=ubuntu\nRUNNING_IN_DOCKER=0\nHAS_SYSTEMD=1\nHAS_SUDO_OR_ROOT=1\nHAS_DOCKER=0\n"},
		InstallOptions: SetupInstallOptions{
			AllowVolumes: true, StorageMode: StorageModeManagedGarage,
			S3AccessKeyID: "ak", S3SecretKey: "sk", GarageRPCSecret: "rpc",
		},
	}
	result, err := manager.Preflight(context.Background())
	if err != nil {
		t.Fatalf("Preflight: %v", err)
	}
	if !result.Supported {
		t.Fatalf("missing docker must not fail core preflight: %+v", result)
	}
	if !strings.Contains(strings.Join(result.Warnings, " "), "Docker") {
		t.Fatalf("expected Docker storage warning: %+v", result)
	}
}

func TestSetupInstallRepairsCoreWhenOptionalStorageIsIncomplete(t *testing.T) {
	executor := &fakeSSHExecutor{output: "HOST_OS=linux\nARCH=amd64\nHAS_KVM=1\nOS_ID=ubuntu\nRUNNING_IN_DOCKER=0\nHAS_SYSTEMD=1\nHAS_SUDO_OR_ROOT=1\n"}
	manager := SetupManager{
		Executor: executor,
		InstallOptions: SetupInstallOptions{
			AllowVolumes: true, StorageMode: StorageModeExternalS3, S3Bucket: "boring-volumes",
		},
	}

	status, err := manager.Install(context.Background())
	if err != nil {
		t.Fatalf("Install: %v", err)
	}
	if !status.Healthy || len(executor.scripts) != 1 {
		t.Fatalf("core repair did not run: status=%+v scripts=%d", status, len(executor.scripts))
	}
	if !strings.Contains(strings.Join(status.Preflight.Warnings, " "), "S3 endpoint") {
		t.Fatalf("storage warning missing from status: %+v", status.Preflight)
	}
}

func TestSetupPreflightRejectsStorageEndpointURLScheme(t *testing.T) {
	manager := SetupManager{
		Executor: &fakeSSHExecutor{output: "HOST_OS=linux\nARCH=amd64\nHAS_KVM=1\nOS_ID=ubuntu\nRUNNING_IN_DOCKER=0\nHAS_SYSTEMD=1\nHAS_SUDO_OR_ROOT=1\n"},
		InstallOptions: SetupInstallOptions{
			AllowVolumes:  true,
			S3Endpoint:    "https://storage.example.test",
			S3Bucket:      "boring-volumes",
			S3AccessKeyID: "access",
			S3SecretKey:   "secret",
		},
	}
	result, err := manager.Preflight(context.Background())
	if err != nil {
		t.Fatalf("Preflight: %v", err)
	}
	if !result.Supported || !strings.Contains(strings.Join(result.Warnings, " "), "without a URL scheme") {
		t.Fatalf("preflight result = %+v", result)
	}
}

func TestSetupInstallErrorIncludesRedactedScriptOutput(t *testing.T) {
	manager := SetupManager{Executor: failingSetupExecutor{}, Token: "super-secret"}
	status, err := manager.Install(context.Background())
	if err == nil {
		t.Fatal("expected setup failure")
	}
	for _, want := range []string{"cloning source", "fatal: clone failed", "exit status 128"} {
		if !strings.Contains(err.Error(), want) {
			t.Fatalf("error %q missing %q", err, want)
		}
	}
	for _, want := range []string{"cloning source", "fatal: clone failed", "<redacted>"} {
		if !strings.Contains(status.Message, want) {
			t.Fatalf("status message %q missing %q", status.Message, want)
		}
	}
	if strings.Contains(err.Error(), "super-secret") || strings.Contains(status.Message, "super-secret") {
		t.Fatalf("setup failure leaked token: err=%q status=%q", err, status.Message)
	}
}

func TestParsePreflightOutputBlocksLocalUnsupportedChecks(t *testing.T) {
	result := ParsePreflightOutput("HOST_OS=windows\nARCH=amd64\nHAS_KVM=0\nOS_ID=ubuntu\nRUNNING_IN_DOCKER=1\nHAS_SYSTEMD=0\nHAS_SUDO_OR_ROOT=0\n")
	if result.Supported {
		t.Fatal("expected local unsupported result")
	}
	joined := strings.Join(result.Issues, "; ")
	for _, want := range []string{
		"local boring-computers setup requires Linux",
		"KVM is not available",
		"Docker",
		"systemd",
		"root or passwordless sudo",
	} {
		if !strings.Contains(joined, want) {
			t.Fatalf("issues %v missing %q", result.Issues, want)
		}
	}
}

func TestLocalCommandExecutorPreflightReportsSupportedLinuxHost(t *testing.T) {
	executor := LocalCommandExecutor{
		RuntimeGOOS:   "linux",
		RuntimeArch:   "amd64",
		OSReleaseData: "ID=ubuntu\nVERSION_ID=\"24.04\"\n",
		PathExists: func(path string) bool {
			return path == "/dev/kvm" || path == "/run/systemd/system"
		},
		EffectiveUID:   func() int { return 0 },
		DockerDetected: func() bool { return false },
		CommandRunner:  func(context.Context, string, ...string) (string, error) { return "", nil },
	}
	out, err := executor.Preflight(context.Background())
	if err != nil {
		t.Fatalf("Preflight: %v", err)
	}
	result := ParsePreflightOutput(out)
	if !result.Supported {
		t.Fatalf("expected supported local host, got issues=%v checks=%v", result.Issues, result.Checks)
	}
	for key, want := range map[string]string{
		"HOST_OS":           "linux",
		"ARCH":              "amd64",
		"HAS_KVM":           "1",
		"OS_ID":             "ubuntu",
		"OS_VERSION":        "24.04",
		"RUNNING_IN_DOCKER": "0",
		"HAS_SYSTEMD":       "1",
		"HAS_SUDO_OR_ROOT":  "1",
		"HAS_DOCKER":        "1",
	} {
		if got := result.Checks[key]; got != want {
			t.Fatalf("check %s = %q, want %q; all checks=%v", key, got, want, result.Checks)
		}
	}
}

func TestLocalGaragePreflightChecksDockerDaemon(t *testing.T) {
	for _, available := range []bool{true, false} {
		executor := LocalCommandExecutor{
			RuntimeGOOS: "linux", EffectiveUID: func() int { return 0 },
			DockerDetected: func() bool { return false },
			CommandRunner: func(ctx context.Context, name string, args ...string) (string, error) {
				if name != "docker" || !reflect.DeepEqual(args, []string{"info"}) {
					t.Fatalf("unexpected probe: %s %v", name, args)
				}
				if _, ok := ctx.Deadline(); !ok {
					t.Fatal("Docker probe must have a deadline")
				}
				if !available {
					return "", errors.New("daemon unavailable")
				}
				return "", nil
			},
		}
		manager := SetupManager{Executor: executor, InstallOptions: SetupInstallOptions{AllowVolumes: true, StorageMode: StorageModeManagedGarage}}
		result, err := manager.Preflight(context.Background())
		if err != nil {
			t.Fatal(err)
		}
		warnsDocker := strings.Contains(strings.Join(result.Warnings, " "), "Docker is required")
		if result.Checks["HAS_DOCKER"] != boolString(available) || warnsDocker == available {
			t.Fatalf("available=%v checks=%v warnings=%v", available, result.Checks, result.Warnings)
		}
	}
}

func TestLocalCommandExecutorRunScriptUsesSudoAndRemovesTempScript(t *testing.T) {
	tempDir := t.TempDir()
	var scriptPath string
	var sawScript bool
	var sawExecutable bool
	executor := LocalCommandExecutor{
		RuntimeGOOS: "linux",
		TempDir:     tempDir,
		PathExists:  func(string) bool { return false },
		EffectiveUID: func() int {
			return 1000
		},
		CommandRunner: func(ctx context.Context, name string, args ...string) (string, error) {
			if name != "sudo" {
				t.Fatalf("command name = %q, want sudo", name)
			}
			if len(args) != 3 || args[0] != "-n" || args[1] != "bash" {
				t.Fatalf("args = %v, want [-n bash script]", args)
			}
			scriptPath = args[2]
			info, err := os.Stat(scriptPath)
			if err != nil {
				t.Fatalf("script should exist during execution: %v", err)
			}
			sawScript = true
			sawExecutable = runtime.GOOS == "windows" || info.Mode().Perm() == 0o700
			return "ok", nil
		},
	}
	out, err := executor.RunScript(context.Background(), "echo local setup")
	if err != nil {
		t.Fatalf("RunScript: %v", err)
	}
	if strings.TrimSpace(out) != "ok" {
		t.Fatalf("output = %q", out)
	}
	if !sawScript || !sawExecutable {
		t.Fatalf("script existed=%v executable0700=%v", sawScript, sawExecutable)
	}
	if _, err := os.Stat(scriptPath); !os.IsNotExist(err) {
		t.Fatalf("temporary script should be removed, stat err=%v", err)
	}
}

func TestLocalCommandExecutorRunScriptEscapesSystemdSandboxWithPasswordlessSudo(t *testing.T) {
	const script = "echo local setup"
	executor := LocalCommandExecutor{
		RuntimeGOOS: "linux",
		PathExists: func(path string) bool {
			return path == "/run/systemd/system"
		},
		EffectiveUID: func() int { return 1000 },
		CommandRunner: func(_ context.Context, name string, args ...string) (string, error) {
			t.Fatalf("unexpected direct command=%q args=%v", name, args)
			return "", nil
		},
		InputCommandRunner: func(_ context.Context, name, input string, args ...string) (string, error) {
			if name != "sudo" || input != script {
				t.Fatalf("command=%q stdin=%q", name, input)
			}
			wantArgs := append([]string{"-n", "systemd-run"}, expectedTransientSystemdScriptArgs()...)
			if !reflect.DeepEqual(args, wantArgs) {
				t.Fatalf("sudo args=%v, want %v", args, wantArgs)
			}
			return "ok", nil
		},
	}

	out, err := executor.RunScript(context.Background(), script)
	if err != nil || strings.TrimSpace(out) != "ok" {
		t.Fatalf("RunScript output=%q err=%v", out, err)
	}
}

func TestLocalCommandExecutorRunScriptEscapesSystemdSandboxAsRoot(t *testing.T) {
	const script = "echo local setup"
	executor := LocalCommandExecutor{
		RuntimeGOOS: "linux",
		PathExists: func(path string) bool {
			return path == "/run/systemd/system"
		},
		EffectiveUID: func() int { return 0 },
		CommandRunner: func(_ context.Context, name string, args ...string) (string, error) {
			t.Fatalf("unexpected direct command=%q args=%v", name, args)
			return "", nil
		},
		InputCommandRunner: func(_ context.Context, name, input string, args ...string) (string, error) {
			if name != "systemd-run" || input != script {
				t.Fatalf("command=%q stdin=%q", name, input)
			}
			if want := expectedTransientSystemdScriptArgs(); !reflect.DeepEqual(args, want) {
				t.Fatalf("systemd-run args=%v, want %v", args, want)
			}
			return "ok", nil
		},
	}

	out, err := executor.RunScript(context.Background(), script)
	if err != nil || strings.TrimSpace(out) != "ok" {
		t.Fatalf("RunScript output=%q err=%v", out, err)
	}
}

func expectedTransientSystemdScriptArgs() []string {
	return []string{
		"--quiet",
		"--pipe",
		"--wait",
		"--collect",
		"--service-type=exec",
		"--property=ProtectSystem=no",
		"--property=PrivateTmp=no",
		"--property=NoNewPrivileges=no",
		"--setenv=PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
		"--setenv=HOME=/root",
		"/bin/bash",
		"-s",
	}
}
