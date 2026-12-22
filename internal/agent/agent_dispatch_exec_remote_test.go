package agent

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/credentials"
	"aurago/internal/inventory"
	"aurago/internal/remote"
	"aurago/internal/security"
)

func TestResolveDeviceSSHAccessUsesCredentialReference(t *testing.T) {
	t.Parallel()

	db, err := inventory.InitDB(filepath.Join(t.TempDir(), "inventory.db"))
	if err != nil {
		t.Fatalf("init inventory db: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })

	if err := credentials.EnsureSchema(db); err != nil {
		t.Fatalf("ensure credentials schema: %v", err)
	}

	vault, err := security.NewVault("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef", filepath.Join(t.TempDir(), "vault.bin"))
	if err != nil {
		t.Fatalf("create vault: %v", err)
	}
	if err := vault.WriteSecret("cred-secret", "supersecret"); err != nil {
		t.Fatalf("write vault secret: %v", err)
	}

	credentialID, err := credentials.Create(db, credentials.Record{
		Name:            "Test SSH",
		Type:            "ssh",
		Host:            "10.0.0.5",
		Username:        "root",
		PasswordVaultID: "cred-secret",
	})
	if err != nil {
		t.Fatalf("create credential: %v", err)
	}

	deviceID, err := inventory.CreateDevice(db, "legacy-device", "server", "ssh", "192.168.1.10", 2222, "legacy", "legacy-secret", credentialID, "desc", nil, "")
	if err != nil {
		t.Fatalf("create device: %v", err)
	}

	device, err := inventory.GetDeviceByID(db, deviceID)
	if err != nil {
		t.Fatalf("get device: %v", err)
	}

	access, err := resolveDeviceSSHAccess(device, db, vault)
	if err != nil {
		t.Fatalf("resolve access: %v", err)
	}

	if access.Host != "192.168.1.10" {
		t.Fatalf("expected the device's own address, got %q", access.Host)
	}
	if access.Username != "root" {
		t.Fatalf("expected username from credential, got %q", access.Username)
	}
	if access.Port != 2222 {
		t.Fatalf("expected port from device, got %d", access.Port)
	}
	if string(access.Secret) != "supersecret" {
		t.Fatalf("expected credential vault secret, got %q", string(access.Secret))
	}

	device.IPAddress = ""
	access, err = resolveDeviceSSHAccess(device, db, vault)
	if err != nil {
		t.Fatalf("resolve access without device address: %v", err)
	}
	if access.Host != "10.0.0.5" {
		t.Fatalf("expected host from credential, got %q", access.Host)
	}
}

func TestResolveDeviceSSHAccessRejectsProtocolNone(t *testing.T) {
	t.Parallel()

	device := inventory.DeviceRecord{
		Name:          "Registry Only",
		Type:          "printer",
		Protocol:      "none",
		IPAddress:     "192.168.1.90",
		Port:          22,
		Username:      "root",
		VaultSecretID: "secret-1",
	}

	_, err := resolveDeviceSSHAccess(device, nil, nil)
	if err == nil {
		t.Fatal("resolveDeviceSSHAccess succeeded for protocol none; expected error")
	}
	if !strings.Contains(err.Error(), `protocol "none"`) {
		t.Fatalf("error = %q, want protocol none guidance", err.Error())
	}
}

func TestRemoteRevokeDeviceFailsWhenStatusPersistenceFails(t *testing.T) {
	t.Parallel()

	db, err := remote.InitDB(filepath.Join(t.TempDir(), "remote.db"))
	if err != nil {
		t.Fatalf("init remote db: %v", err)
	}
	if err := db.Close(); err != nil {
		t.Fatalf("close remote db: %v", err)
	}

	hub := remote.NewRemoteHub(db, nil, nil)
	out := remoteRevokeDevice(hub, ToolCall{DeviceID: "device-1"}, nil)
	if !strings.Contains(out, `"status":"error"`) {
		t.Fatalf("expected error output, got %s", out)
	}
	if !strings.Contains(out, "failed to persist revoked status") {
		t.Fatalf("expected persistence error, got %s", out)
	}
}

func TestRemoteDesktopScreenshotStoresImageDataByDefault(t *testing.T) {
	t.Parallel()

	db, err := remote.InitDB(filepath.Join(t.TempDir(), "remote.db"))
	if err != nil {
		t.Fatalf("init remote db: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	deviceID, err := remote.CreateDevice(db, remote.DeviceRecord{
		Name:   "agodesk",
		Status: "approved",
		Tags:   []string{"agodesk", "desktop-client"},
	})
	if err != nil {
		t.Fatalf("create device: %v", err)
	}

	imageBytes := []byte("fake-png")
	outputPayload := map[string]interface{}{
		"source":      "display",
		"display_id":  "display-0",
		"format":      "png",
		"mime":        "image/png",
		"width":       640,
		"height":      480,
		"data_base64": base64.StdEncoding.EncodeToString(imageBytes),
	}
	outputJSON, _ := json.Marshal(outputPayload)
	hub := remote.NewRemoteHub(db, nil, slog.Default())
	hub.RegisterCommandTransport("agodesk", &agentRecordingTransport{
		connected: map[string]bool{deviceID: true},
		output:    string(outputJSON),
	})

	cfg := &config.Config{}
	cfg.RemoteControl.Enabled = true
	cfg.Directories.WorkspaceDir = t.TempDir()

	out := handleRemoteControl(context.Background(), ToolCall{
		Operation: "desktop_screenshot",
		DeviceID:  deviceID,
		Params: map[string]interface{}{
			"format": "png",
		},
	}, cfg, hub, slog.Default())
	if !strings.Contains(out, `"status":"ok"`) {
		t.Fatalf("expected ok output, got %s", out)
	}
	if strings.Contains(out, "fake-png") || strings.Contains(out, "data_base64") {
		t.Fatalf("screenshot output should not expose base64 by default: %s", out)
	}

	var payload struct {
		Status         string `json:"status"`
		ScreenshotPath string `json:"screenshot_path"`
	}
	decodeToolOutputJSONForRemoteTest(t, out, &payload)
	if payload.ScreenshotPath == "" {
		t.Fatalf("missing screenshot_path in output: %s", out)
	}
	data, err := os.ReadFile(payload.ScreenshotPath)
	if err != nil {
		t.Fatalf("read stored screenshot: %v", err)
	}
	if string(data) != string(imageBytes) {
		t.Fatalf("stored screenshot bytes = %q, want %q", string(data), string(imageBytes))
	}
}

func TestRemoteDesktopScreenshotErrorsWhenImageDataMissing(t *testing.T) {
	t.Parallel()

	db, err := remote.InitDB(filepath.Join(t.TempDir(), "remote.db"))
	if err != nil {
		t.Fatalf("init remote db: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	deviceID, err := remote.CreateDevice(db, remote.DeviceRecord{
		Name:   "agodesk",
		Status: "approved",
		Tags:   []string{"agodesk", "desktop-client"},
	})
	if err != nil {
		t.Fatalf("create device: %v", err)
	}

	outputJSON, _ := json.Marshal(map[string]interface{}{
		"source":     "display",
		"display_id": "display-0",
		"format":     "png",
		"mime":       "image/png",
		"width":      640,
		"height":     480,
	})
	hub := remote.NewRemoteHub(db, nil, slog.Default())
	hub.RegisterCommandTransport("agodesk", &agentRecordingTransport{
		connected: map[string]bool{deviceID: true},
		output:    string(outputJSON),
	})

	cfg := &config.Config{}
	cfg.RemoteControl.Enabled = true
	cfg.Directories.WorkspaceDir = t.TempDir()

	out := handleRemoteControl(context.Background(), ToolCall{
		Operation: "desktop_screenshot",
		DeviceID:  deviceID,
		Params: map[string]interface{}{
			"format": "png",
		},
	}, cfg, hub, slog.Default())
	if !strings.Contains(out, `"status":"error"`) || !strings.Contains(out, "missing desktop screenshot data_base64") {
		t.Fatalf("expected missing data_base64 error, got %s", out)
	}
}

func TestRemoteDesktopInputMapsInputActionToClientAction(t *testing.T) {
	t.Parallel()

	db, err := remote.InitDB(filepath.Join(t.TempDir(), "remote.db"))
	if err != nil {
		t.Fatalf("init remote db: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	deviceID, err := remote.CreateDevice(db, remote.DeviceRecord{
		Name:   "agodesk",
		Status: "approved",
		Tags:   []string{"agodesk", "desktop-client"},
	})
	if err != nil {
		t.Fatalf("create device: %v", err)
	}

	transport := &agentRecordingTransport{
		connected: map[string]bool{deviceID: true},
		output:    `{"accepted":true}`,
	}
	hub := remote.NewRemoteHub(db, nil, slog.Default())
	hub.RegisterCommandTransport("agodesk", transport)

	cfg := &config.Config{}
	cfg.RemoteControl.Enabled = true

	out := handleRemoteControl(context.Background(), ToolCall{
		Operation: "desktop_input",
		DeviceID:  deviceID,
		Params: map[string]interface{}{
			"kind":         "mouse_click",
			"x":            100,
			"y":            200,
			"button":       "left",
			"input_action": "click",
		},
	}, cfg, hub, slog.Default())
	if !strings.Contains(out, `"status":"ok"`) {
		t.Fatalf("expected ok output, got %s", out)
	}
	if len(transport.calls) != 1 {
		t.Fatalf("transport calls = %d, want 1", len(transport.calls))
	}
	if got := transport.calls[0].Args["action"]; got != "click" {
		t.Fatalf("desktop_input action = %#v, want click", got)
	}
	if _, ok := transport.calls[0].Args["input_action"]; ok {
		t.Fatalf("desktop_input should not forward input_action alias: %#v", transport.calls[0].Args)
	}
}

func TestSendAgoDeskChatRoutesThroughRemoteHubTransport(t *testing.T) {
	t.Parallel()

	db, err := remote.InitDB(filepath.Join(t.TempDir(), "remote.db"))
	if err != nil {
		t.Fatalf("init remote db: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	deviceID, err := remote.CreateDevice(db, remote.DeviceRecord{
		Name:   "agodesk",
		Status: "approved",
		Tags:   []string{"agodesk", "desktop-client"},
	})
	if err != nil {
		t.Fatalf("create device: %v", err)
	}

	transport := &agentRecordingTransport{
		connected: map[string]bool{deviceID: true},
	}
	hub := remote.NewRemoteHub(db, nil, slog.Default())
	hub.RegisterCommandTransport("agodesk", transport)

	out, handled := dispatchMessagingCases(context.Background(), ToolCall{
		Action:   "send_agodesk_chat",
		DeviceID: deviceID,
		Params: map[string]interface{}{
			"message": "mission update",
		},
	}, &DispatchContext{
		Cfg:       &config.Config{},
		Logger:    slog.Default(),
		RemoteHub: hub,
	})
	if !handled {
		t.Fatal("send_agodesk_chat should be handled by messaging dispatch")
	}
	if !strings.Contains(out, `"status":"success"`) {
		t.Fatalf("expected success output, got %s", out)
	}
	if len(transport.calls) != 1 {
		t.Fatalf("transport calls = %d, want 1", len(transport.calls))
	}
	if got := transport.calls[0].Operation; got != "agodesk_chat_message" {
		t.Fatalf("operation = %q, want agodesk_chat_message", got)
	}
	if got := transport.calls[0].Args["message"]; got != "mission update" {
		t.Fatalf("message arg = %#v, want mission update", got)
	}
}

func TestSendAgoDeskChatForwardsConversationID(t *testing.T) {
	t.Parallel()

	db, err := remote.InitDB(filepath.Join(t.TempDir(), "remote.db"))
	if err != nil {
		t.Fatalf("remote InitDB: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	deviceID, err := remote.CreateDevice(db, remote.DeviceRecord{
		Name:   "agodesk",
		Status: "approved",
		Tags:   []string{"agodesk"},
	})
	if err != nil {
		t.Fatalf("create device: %v", err)
	}

	transport := &agentRecordingTransport{connected: map[string]bool{deviceID: true}}
	hub := remote.NewRemoteHub(db, nil, slog.Default())
	hub.RegisterCommandTransport("agodesk", transport)

	out, handled := dispatchMessagingCases(context.Background(), ToolCall{
		Action: "send_agodesk_chat",
		Params: map[string]interface{}{
			"device_id":       deviceID,
			"message":         "mission update",
			"conversation_id": "sess-push",
		},
	}, &DispatchContext{
		Cfg:       &config.Config{},
		Logger:    slog.Default(),
		RemoteHub: hub,
	})
	if !handled || !strings.Contains(out, `"status":"success"`) {
		t.Fatalf("send_agodesk_chat output = %s, handled=%v", out, handled)
	}
	if len(transport.calls) != 1 {
		t.Fatalf("transport calls = %d, want 1", len(transport.calls))
	}
	if got := transport.calls[0].Args["conversation_id"]; got != "sess-push" {
		t.Fatalf("conversation_id arg = %#v, want sess-push", got)
	}
}

func TestRemoteDesktopInputBlockedByGlobalReadOnly(t *testing.T) {
	t.Parallel()

	cfg := &config.Config{}
	cfg.RemoteControl.Enabled = true
	cfg.RemoteControl.ReadOnly = true
	hub := remote.NewRemoteHub(nil, nil, slog.Default())

	out := handleRemoteControl(context.Background(), ToolCall{
		Operation: "desktop_input",
		DeviceID:  "agodesk-1",
		Params: map[string]interface{}{
			"kind": "mouse_click",
		},
	}, cfg, hub, slog.Default())
	if !strings.Contains(out, `"status":"error"`) || !strings.Contains(out, "read-only") {
		t.Fatalf("expected read-only error, got %s", out)
	}
}

// device_status shows the paths that apply: the device's own list, or the
// global remote_control.allowed_paths when that is empty.
func TestRemoteDeviceStatusShowsEffectiveAllowedPaths(t *testing.T) {
	t.Parallel()

	db, err := remote.InitDB(filepath.Join(t.TempDir(), "remote.db"))
	if err != nil {
		t.Fatalf("init remote db: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	bareID, err := remote.CreateDevice(db, remote.DeviceRecord{Name: "bare", Status: "offline"})
	if err != nil {
		t.Fatalf("create device: %v", err)
	}
	ownID, err := remote.CreateDevice(db, remote.DeviceRecord{Name: "own", Status: "offline", AllowedPaths: []string{"/data"}})
	if err != nil {
		t.Fatalf("create device: %v", err)
	}
	hub := remote.NewRemoteHub(db, nil, slog.Default())
	hub.DefaultAllowedPaths = func() []string { return []string{"/srv"} }

	for deviceID, want := range map[string]string{bareID: "/srv", ownID: "/data"} {
		out := remoteDeviceStatus(hub, ToolCall{DeviceID: deviceID}, slog.Default())
		var payload struct {
			AllowedPaths []string `json:"allowed_paths"`
		}
		if err := json.Unmarshal([]byte(toolOutputPayloadForTest(t, out)), &payload); err != nil {
			t.Fatalf("decode device_status: %v (%s)", err, out)
		}
		if len(payload.AllowedPaths) != 1 || payload.AllowedPaths[0] != want {
			t.Fatalf("device_status allowed_paths = %q, want [%s]", payload.AllowedPaths, want)
		}
	}
}

func TestRemoteControlShellSessionOpsDispatchToRemoteHub(t *testing.T) {
	t.Parallel()

	db, err := remote.InitDB(filepath.Join(t.TempDir(), "remote.db"))
	if err != nil {
		t.Fatalf("init remote db: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	deviceID, err := remote.CreateDevice(db, remote.DeviceRecord{Name: "agodesk", Status: "approved", Tags: []string{"agodesk", "desktop-client"}})
	if err != nil {
		t.Fatalf("create device: %v", err)
	}
	transport := &agentRecordingTransport{connected: map[string]bool{deviceID: true}, output: `{"session_id":"sh-1"}`}
	hub := remote.NewRemoteHub(db, nil, slog.Default())
	hub.RegisterCommandTransport("agodesk", transport)
	cfg := &config.Config{}
	cfg.RemoteControl.Enabled = true

	calls := []struct {
		operation string
		params    map[string]interface{}
		wantOp    string
	}{
		{"shell_session_start", map[string]interface{}{"command": "npm run dev", "cwd_id": "workspace", "initial_wait_ms": float64(1000)}, remote.OpShellSessionStart},
		{"shell_session_read", map[string]interface{}{"session_id": "sh-1", "offset": float64(-2000), "limit": float64(2000), "wait_ms": float64(250)}, remote.OpShellSessionRead},
		{"shell_session_input", map[string]interface{}{"session_id": "sh-1", "input": "q"}, remote.OpShellSessionInput},
		{"shell_session_stop", map[string]interface{}{"session_id": "sh-1"}, remote.OpShellSessionStop},
		{"shell_session_list", map[string]interface{}{"limit": float64(10)}, remote.OpShellSessionList},
	}
	for _, tc := range calls {
		out := handleRemoteControl(context.Background(), ToolCall{
			Action:    "remote_control_shell",
			Operation: tc.operation,
			DeviceID:  deviceID,
			Params:    tc.params,
		}, cfg, hub, slog.Default())
		if !strings.Contains(out, `"status":"ok"`) {
			t.Fatalf("%s expected ok output, got %s", tc.operation, out)
		}
	}
	if len(transport.calls) != len(calls) {
		t.Fatalf("transport calls = %d, want %d", len(transport.calls), len(calls))
	}
	for i, tc := range calls {
		if got := transport.calls[i].Operation; got != tc.wantOp {
			t.Fatalf("call %d operation = %q, want %q", i, got, tc.wantOp)
		}
	}
	if got := transport.calls[0].Args["initial_wait_ms"]; got != float64(1000) {
		t.Fatalf("initial_wait_ms = %#v, want 1000", got)
	}
	if got := transport.calls[1].Args["offset"]; got != float64(-2000) {
		t.Fatalf("offset = %#v, want -2000", got)
	}
	if got := transport.calls[2].Args["input"]; got != "q" {
		t.Fatalf("input = %#v, want q", got)
	}
}

func TestRemoteControlFilePatchDefaultsDryRunAndPreservesErrorCode(t *testing.T) {
	t.Parallel()

	db, err := remote.InitDB(filepath.Join(t.TempDir(), "remote.db"))
	if err != nil {
		t.Fatalf("init remote db: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	deviceID, err := remote.CreateDevice(db, remote.DeviceRecord{Name: "agodesk", Status: "approved", Tags: []string{"agodesk", "desktop-client"}})
	if err != nil {
		t.Fatalf("create device: %v", err)
	}
	transport := &agentRecordingTransport{
		connected: map[string]bool{deviceID: true},
		status:    "error",
		errorCode: "FILE_PATCH_MISMATCH",
		errText:   "FILE_PATCH_MISMATCH: old_text did not match",
	}
	hub := remote.NewRemoteHub(db, nil, slog.Default())
	hub.RegisterCommandTransport("agodesk", transport)
	cfg := &config.Config{}
	cfg.RemoteControl.Enabled = true

	out := handleRemoteControl(context.Background(), ToolCall{
		Action:    "remote_control_files",
		Operation: "file_patch",
		DeviceID:  deviceID,
		Params: map[string]interface{}{
			"root_id":         "workspace",
			"path":            "src/main.go",
			"expected_sha256": strings.Repeat("a", 64),
			"patches": []interface{}{
				map[string]interface{}{"old_text": "socket.connect();", "new_text": "await socket.connect();", "expected_occurrences": float64(1)},
			},
		},
	}, cfg, hub, slog.Default())
	if !strings.Contains(out, `"status":"error"`) || !strings.Contains(out, `"error_code":"FILE_PATCH_MISMATCH"`) {
		t.Fatalf("expected preserved FILE_PATCH_MISMATCH output, got %s", out)
	}
	if len(transport.calls) != 1 {
		t.Fatalf("transport calls = %d, want 1", len(transport.calls))
	}
	call := transport.calls[0]
	if call.Operation != remote.OpFilePatch {
		t.Fatalf("operation = %q, want %q", call.Operation, remote.OpFilePatch)
	}
	if got := call.Args["dry_run"]; got != true {
		t.Fatalf("dry_run = %#v, want true", got)
	}
	if got := call.Args["expected_sha256"]; got != strings.Repeat("a", 64) {
		t.Fatalf("expected_sha256 = %#v", got)
	}
	if _, ok := call.Args["patches"].([]interface{}); !ok {
		t.Fatalf("patches = %#v, want []interface{}", call.Args["patches"])
	}
}

func TestRemoteControlFilePatchRequiresExpectedSHA256(t *testing.T) {
	t.Parallel()

	cfg := &config.Config{}
	cfg.RemoteControl.Enabled = true
	hub := remote.NewRemoteHub(nil, nil, slog.Default())
	out := handleRemoteControl(context.Background(), ToolCall{
		Action:    "remote_control_files",
		Operation: "file_patch",
		DeviceID:  "agodesk-1",
		Params: map[string]interface{}{
			"path": "src/main.go",
			"patches": []interface{}{
				map[string]interface{}{"old_text": "a", "new_text": "b", "expected_occurrences": float64(1)},
			},
		},
	}, cfg, hub, slog.Default())
	if !strings.Contains(out, `"status":"error"`) || !strings.Contains(out, "expected_sha256") {
		t.Fatalf("expected expected_sha256 error, got %s", out)
	}
}

func TestRemoteControlComputerUseReadOnlyPolicy(t *testing.T) {
	t.Parallel()

	db, err := remote.InitDB(filepath.Join(t.TempDir(), "remote.db"))
	if err != nil {
		t.Fatalf("init remote db: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	deviceID, err := remote.CreateDevice(db, remote.DeviceRecord{
		Name:   "agodesk",
		Status: "approved",
		Tags:   []string{"agodesk", "desktop-client"},
	})
	if err != nil {
		t.Fatalf("create device: %v", err)
	}

	transport := &agentRecordingTransport{
		connected: map[string]bool{deviceID: true},
		output:    `{"window_id":"win-1","element_count":1}`,
	}
	hub := remote.NewRemoteHub(db, nil, slog.Default())
	hub.RegisterCommandTransport("agodesk", transport)

	cfg := &config.Config{}
	cfg.RemoteControl.Enabled = true
	cfg.RemoteControl.ReadOnly = true

	for _, blocked := range []string{"desktop_ui_action", "desktop_browser_action"} {
		out := handleRemoteControl(context.Background(), ToolCall{
			Operation: blocked,
			DeviceID:  deviceID,
			Params: map[string]interface{}{
				"action":     "click",
				"element_id": "elem-1",
				"selector":   "#submit",
			},
		}, cfg, hub, slog.Default())
		if !strings.Contains(out, `"status":"error"`) || !strings.Contains(out, "read-only") {
			t.Fatalf("%s expected read-only error, got %s", blocked, out)
		}
	}
	if len(transport.calls) != 0 {
		t.Fatalf("read-only action operations should not dispatch, calls = %#v", transport.calls)
	}

	out := handleRemoteControl(context.Background(), ToolCall{
		Operation: "desktop_ui_tree",
		DeviceID:  deviceID,
		Params: map[string]interface{}{
			"window_id": "win-1",
		},
	}, cfg, hub, slog.Default())
	if !strings.Contains(out, `"status":"ok"`) {
		t.Fatalf("desktop_ui_tree should be allowed in read-only mode, got %s", out)
	}
	if len(transport.calls) != 1 || transport.calls[0].Operation != remote.OpDesktopUITree {
		t.Fatalf("read-only ui tree call = %#v", transport.calls)
	}
}

func TestRemoteControlComputerUseActionOperationsRequireAction(t *testing.T) {
	t.Parallel()

	cfg := &config.Config{}
	cfg.RemoteControl.Enabled = true
	hub := remote.NewRemoteHub(nil, nil, slog.Default())

	for _, op := range []string{"desktop_ui_action", "desktop_browser_action"} {
		out := handleRemoteControl(context.Background(), ToolCall{
			Operation: op,
			DeviceID:  "agodesk-1",
			Params: map[string]interface{}{
				"element_id": "elem-1",
				"selector":   "#submit",
			},
		}, cfg, hub, slog.Default())
		if !strings.Contains(out, `"status":"error"`) || !strings.Contains(out, "'action' is required") {
			t.Fatalf("%s expected missing action error, got %s", op, out)
		}
	}
}

func TestRemoteControlComputerUseOperationsForwardParams(t *testing.T) {
	t.Parallel()

	db, err := remote.InitDB(filepath.Join(t.TempDir(), "remote.db"))
	if err != nil {
		t.Fatalf("init remote db: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	deviceID, err := remote.CreateDevice(db, remote.DeviceRecord{
		Name:   "agodesk",
		Status: "approved",
		Tags:   []string{"agodesk", "desktop-client"},
	})
	if err != nil {
		t.Fatalf("create device: %v", err)
	}

	transport := &agentRecordingTransport{
		connected: map[string]bool{deviceID: true},
		output:    `{"accepted":true}`,
	}
	hub := remote.NewRemoteHub(db, nil, slog.Default())
	hub.RegisterCommandTransport("agodesk", transport)

	cfg := &config.Config{}
	cfg.RemoteControl.Enabled = true

	for _, tc := range []struct {
		toolOperation string
		remoteOp      string
		params        map[string]interface{}
	}{
		{toolOperation: "desktop_list_displays", remoteOp: remote.OpDesktopListDisplays},
		{toolOperation: "desktop_list_windows", remoteOp: remote.OpDesktopListWindows},
		{toolOperation: "desktop_active_window", remoteOp: remote.OpDesktopActiveWindow},
		{toolOperation: "desktop_host_info", remoteOp: remote.OpDesktopHostInfo},
		{toolOperation: "desktop_ui_tree", remoteOp: remote.OpDesktopUITree, params: map[string]interface{}{"window_id": "win-1"}},
		{toolOperation: "desktop_ui_action", remoteOp: remote.OpDesktopUIAction, params: map[string]interface{}{"element_id": "elem-1", "action": "focus"}},
		{toolOperation: "desktop_browser_connect", remoteOp: remote.OpDesktopBrowserConnect, params: map[string]interface{}{"endpoint": "http://127.0.0.1:9222"}},
		{toolOperation: "desktop_browser_snapshot", remoteOp: remote.OpDesktopBrowserSnapshot, params: map[string]interface{}{"selector": "#app", "include_html": true}},
		{toolOperation: "desktop_browser_action", remoteOp: remote.OpDesktopBrowserAction, params: map[string]interface{}{"selector": "#name", "action": "fill", "value": "Ada"}},
		{toolOperation: "desktop_browser_disconnect", remoteOp: remote.OpDesktopBrowserDisconnect},
	} {
		out := handleRemoteControl(context.Background(), ToolCall{
			Operation: tc.toolOperation,
			DeviceID:  deviceID,
			Params:    tc.params,
		}, cfg, hub, slog.Default())
		if !strings.Contains(out, `"status":"ok"`) {
			t.Fatalf("%s expected ok output, got %s", tc.toolOperation, out)
		}
		if got := transport.calls[len(transport.calls)-1].Operation; got != tc.remoteOp {
			t.Fatalf("%s dispatched operation = %q, want %q", tc.toolOperation, got, tc.remoteOp)
		}
	}
	last := transport.calls[len(transport.calls)-2]
	if got := last.Args["value"]; got != "Ada" {
		t.Fatalf("desktop_browser_action value arg = %#v, want Ada", got)
	}
}

func TestRemoteFileOperationsForwardAgoDeskRootID(t *testing.T) {
	t.Parallel()

	db, err := remote.InitDB(filepath.Join(t.TempDir(), "remote.db"))
	if err != nil {
		t.Fatalf("init remote db: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	deviceID, err := remote.CreateDevice(db, remote.DeviceRecord{
		Name:   "agodesk",
		Status: "approved",
		Tags:   []string{"agodesk", "desktop-client"},
	})
	if err != nil {
		t.Fatalf("create device: %v", err)
	}

	transport := &agentRecordingTransport{
		connected: map[string]bool{deviceID: true},
		output:    "package main\n",
	}
	hub := remote.NewRemoteHub(db, nil, slog.Default())
	hub.RegisterCommandTransport("agodesk", transport)

	cfg := &config.Config{}
	cfg.RemoteControl.Enabled = true

	out := handleRemoteControl(context.Background(), ToolCall{
		Operation: "read_file",
		DeviceID:  deviceID,
		Path:      "src/main.go",
		Params: map[string]interface{}{
			"root_id": "workspace",
		},
	}, cfg, hub, slog.Default())
	if !strings.Contains(out, `"status":"ok"`) {
		t.Fatalf("expected ok output, got %s", out)
	}
	if len(transport.calls) != 1 {
		t.Fatalf("transport calls = %d, want 1", len(transport.calls))
	}
	if got := transport.calls[0].Args["root_id"]; got != "workspace" {
		t.Fatalf("root_id arg = %#v, want workspace", got)
	}
}

func TestRemoteReadFileUsesNestedAgoDeskFileParams(t *testing.T) {
	t.Parallel()

	db, err := remote.InitDB(filepath.Join(t.TempDir(), "remote.db"))
	if err != nil {
		t.Fatalf("init remote db: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	deviceID, err := remote.CreateDevice(db, remote.DeviceRecord{
		Name:   "agodesk",
		Status: "approved",
		Tags:   []string{"agodesk", "desktop-client"},
	})
	if err != nil {
		t.Fatalf("create device: %v", err)
	}

	transport := &agentRecordingTransport{
		connected: map[string]bool{deviceID: true},
		output:    "pdf-bytes",
	}
	hub := remote.NewRemoteHub(db, nil, slog.Default())
	hub.RegisterCommandTransport("agodesk", transport)

	cfg := &config.Config{}
	cfg.RemoteControl.Enabled = true

	remotePath := "Baf\u00f6g_Johannes_08.2019/01_Baf\u00f6g_Bewilligungsbescheid.pdf"
	out := handleRemoteControl(context.Background(), ToolCall{
		Action:    "remote_control",
		Operation: "read_file",
		DeviceID:  deviceID,
		Params: map[string]interface{}{
			"operation": "read_file",
			"params": map[string]interface{}{
				"root_id": "baf-g-872e1d24",
				"path":    remotePath,
			},
		},
	}, cfg, hub, slog.Default())
	if !strings.Contains(out, `"status":"ok"`) {
		t.Fatalf("expected ok output, got %s", out)
	}
	if len(transport.calls) != 1 {
		t.Fatalf("transport calls = %d, want 1", len(transport.calls))
	}
	call := transport.calls[0]
	if got := call.Operation; got != remote.OpFileRead {
		t.Fatalf("operation = %q, want %q", got, remote.OpFileRead)
	}
	if got := call.Args["root_id"]; got != "baf-g-872e1d24" {
		t.Fatalf("root_id arg = %#v, want baf-g-872e1d24", got)
	}
	if got := call.Args["path"]; got != remotePath {
		t.Fatalf("path arg = %#v, want %s", got, remotePath)
	}
}

func TestRemoteListFilesUsesNestedAgoDeskFileParams(t *testing.T) {
	t.Parallel()

	db, err := remote.InitDB(filepath.Join(t.TempDir(), "remote.db"))
	if err != nil {
		t.Fatalf("init remote db: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	deviceID, err := remote.CreateDevice(db, remote.DeviceRecord{
		Name:   "agodesk",
		Status: "approved",
		Tags:   []string{"agodesk", "desktop-client"},
	})
	if err != nil {
		t.Fatalf("create device: %v", err)
	}

	transport := &agentRecordingTransport{
		connected: map[string]bool{deviceID: true},
		output:    `{"files":[]}`,
	}
	hub := remote.NewRemoteHub(db, nil, slog.Default())
	hub.RegisterCommandTransport("agodesk", transport)

	cfg := &config.Config{}
	cfg.RemoteControl.Enabled = true

	out := handleRemoteControl(context.Background(), ToolCall{
		Action:    "remote_control",
		Operation: "list_files",
		DeviceID:  deviceID,
		Params: map[string]interface{}{
			"operation": "list_files",
			"params": map[string]interface{}{
				"root_id":   "baf-g-872e1d24",
				"path":      ".",
				"recursive": true,
			},
		},
	}, cfg, hub, slog.Default())
	if !strings.Contains(out, `"status":"ok"`) {
		t.Fatalf("expected ok output, got %s", out)
	}
	if len(transport.calls) != 1 {
		t.Fatalf("transport calls = %d, want 1", len(transport.calls))
	}
	call := transport.calls[0]
	if got := call.Operation; got != remote.OpFileList {
		t.Fatalf("operation = %q, want %q", got, remote.OpFileList)
	}
	if got := call.Args["root_id"]; got != "baf-g-872e1d24" {
		t.Fatalf("root_id arg = %#v, want baf-g-872e1d24", got)
	}
	if got := call.Args["path"]; got != "." {
		t.Fatalf("path arg = %#v, want .", got)
	}
	if got := call.Args["recursive"]; got != true {
		t.Fatalf("recursive arg = %#v, want true", got)
	}
}

func TestRemoteFileSearchUsesNestedAgoDeskSearchOperation(t *testing.T) {
	t.Parallel()

	db, err := remote.InitDB(filepath.Join(t.TempDir(), "remote.db"))
	if err != nil {
		t.Fatalf("init remote db: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	deviceID, err := remote.CreateDevice(db, remote.DeviceRecord{
		Name:   "agodesk",
		Status: "approved",
		Tags:   []string{"agodesk", "desktop-client"},
	})
	if err != nil {
		t.Fatalf("create device: %v", err)
	}

	transport := &agentRecordingTransport{
		connected: map[string]bool{deviceID: true},
		output:    `{"matches":[]}`,
	}
	hub := remote.NewRemoteHub(db, nil, slog.Default())
	hub.RegisterCommandTransport("agodesk", transport)

	cfg := &config.Config{}
	cfg.RemoteControl.Enabled = true

	out := handleRemoteControl(context.Background(), ToolCall{
		Action:    "remote_control",
		Operation: "file_search",
		DeviceID:  deviceID,
		Params: map[string]interface{}{
			"operation": "file_search",
			"params": map[string]interface{}{
				"root_id":   "baf-g-872e1d24",
				"path":      ".",
				"operation": "grep_recursive",
				"pattern":   "Johannes",
			},
		},
	}, cfg, hub, slog.Default())
	if !strings.Contains(out, `"status":"ok"`) {
		t.Fatalf("expected ok output, got %s", out)
	}
	if len(transport.calls) != 1 {
		t.Fatalf("transport calls = %d, want 1", len(transport.calls))
	}
	call := transport.calls[0]
	if got := call.Operation; got != remote.OpFileSearch {
		t.Fatalf("operation = %q, want %q", got, remote.OpFileSearch)
	}
	if got := call.Args["operation"]; got != "grep_recursive" {
		t.Fatalf("file_search operation arg = %#v, want grep_recursive", got)
	}
	if got := call.Args["root_id"]; got != "baf-g-872e1d24" {
		t.Fatalf("root_id arg = %#v, want baf-g-872e1d24", got)
	}
	if got := call.Args["path"]; got != "." {
		t.Fatalf("path arg = %#v, want .", got)
	}
	if got := call.Args["pattern"]; got != "Johannes" {
		t.Fatalf("pattern arg = %#v, want Johannes", got)
	}
}

type agentRecordingTransport struct {
	connected map[string]bool
	output    string
	status    string
	errorCode string
	errText   string
	calls     []remote.CommandPayload
}

func (t *agentRecordingTransport) IsConnected(deviceID string) bool {
	return t.connected[deviceID]
}

func (t *agentRecordingTransport) Disconnect(string) {}

func (t *agentRecordingTransport) SendCommand(ctx context.Context, deviceID string, cmd remote.CommandPayload, timeout time.Duration) (remote.ResultPayload, error) {
	t.calls = append(t.calls, cmd)
	status := t.status
	if status == "" {
		status = "ok"
	}
	return remote.ResultPayload{CommandID: cmd.CommandID, Status: status, Output: t.output, ErrorCode: t.errorCode, Error: t.errText}, nil
}

func decodeToolOutputJSONForRemoteTest(t *testing.T, out string, target interface{}) {
	t.Helper()
	raw := strings.TrimPrefix(out, "Tool Output: ")
	if err := json.Unmarshal([]byte(raw), target); err != nil {
		t.Fatalf("decode tool output %q: %v", out, err)
	}
}
