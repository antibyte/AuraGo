package agent

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"sync"

	"aurago/internal/config"
	"aurago/internal/tools"
	"aurago/internal/unkernel"
)

type browserLinuxRunBinding struct {
	mu     sync.Mutex
	target unkernel.BridgeTarget
}

// Bind only when the call can proceed to approval. Discovery and policy previews never select a guest.
func bindBrowserLinuxTarget(dc *DispatchContext, operation string) *ToolDispatchResult {
	var zero unkernel.BridgeTarget
	if run := dc.browserLinuxRun; run != nil {
		run.mu.Lock()
		defer run.mu.Unlock()
	}
	status := tools.BrowserLinuxPageStatus()
	if dc.browserLinuxTarget == zero {
		if run := dc.browserLinuxRun; run != nil {
			if run.target == zero {
				run.target = status.Target
			}
			dc.browserLinuxTarget = run.target
		} else {
			dc.browserLinuxTarget = status.Target
		}
	}
	if dc.browserLinuxTarget != status.Target {
		return actionPolicyRefusal("browser_linux_target_changed", "The selected browser Linux page changed. Start a new agent run to select the current page.", ToolResultDenied)
	}
	if dc.browserLinuxTarget == zero && operation != "status" {
		return actionPolicyRefusal("browser_linux_not_open", "The browser Linux is not open. Open Linux (unkernel) in the AuraGo desktop.", ToolResultNeedsSetup)
	}
	if dc.browserLinuxTarget != zero && dc.browserLinuxLabel == "" {
		dc.browserLinuxLabel = fmt.Sprintf("%s / %s (%s)", status.Distro, status.Mode, status.Target.PageID)
	}
	return nil
}

// browserLinuxConfigEnabled is the configuration gate of the browser_linux tool. The guest
// shares one Wisp connection for the agent and the user, so while the guest network is on
// the tool also needs the agent's network switch (the run's permission is checked at dispatch).
func browserLinuxConfigEnabled(cfg *config.Config) bool {
	return cfg != nil && cfg.Unkernel.Enabled && cfg.Unkernel.AgentAccess &&
		(!cfg.Unkernel.Network.Enabled || cfg.Agent.AllowNetworkRequests)
}

// browserLinuxArguments drops what every native schema carries besides the tool's own
// arguments (the session task list and the Guardian notes), so the strict decode that
// follows rejects only real unknown fields.
func browserLinuxArguments(params map[string]interface{}) map[string]interface{} {
	out := make(map[string]interface{}, len(params))
	for key, value := range params {
		if key == "_todo" || strings.HasPrefix(key, "_guardian_") {
			continue
		}
		out[key] = value
	}
	return out
}

// browserLinuxArgumentKeys are the only argument names the dispatcher accepts, spelled exactly. The decoder
// that follows matches names case-insensitively, while the action policy reads content_base64 by its exact name.
var browserLinuxArgumentKeys = map[string]struct{}{
	"operation": {}, "command": {}, "cwd": {}, "stdin": {}, "as_root": {}, "timeout_seconds": {},
	"path": {}, "content": {}, "content_base64": {},
}

// browserLinuxPolicyMaxBase64bounds what the action policy decodes: 5 MiB of file content in base64.
const browserLinuxPolicyMaxBase64 = (5<<20)/3*4 + 4

// browserLinuxPolicyArguments adds the decoded content_base64 of a write_file call to the arguments the
// egress policy scans for registered secrets, so base64 does not hide a Vault value on its way into the
// user's Linux. Other tools and undecodable or oversized values are returned unchanged.
func browserLinuxPolicyArguments(tool string, args map[string]interface{}) map[string]interface{} {
	if tool != "browser_linux" {
		return args
	}
	encoded, _ := args["content_base64"].(string)
	if encoded == "" || len(encoded) > browserLinuxPolicyMaxBase64 {
		return args
	}
	decoded, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil {
		if decoded, err = base64.RawStdEncoding.DecodeString(encoded); err != nil {
			return args
		}
	}
	out := make(map[string]interface{}, len(args)+1)
	for key, value := range args {
		out[key] = value
	}
	out["content_base64_decoded"] = string(decoded)
	return out
}

// dispatchBrowserLinux forwards one call to the user's browser Linux through the server's hub.
// Every result of the tool is isolated external data: error messages of the page carry guest output.
func dispatchBrowserLinux(ctx context.Context, tc ToolCall, dc *DispatchContext) string {
	cfg := dc.Cfg
	if !browserLinuxConfigEnabled(cfg) {
		return "Tool Output: " + tools.ErrorJSON("The browser Linux is disabled by the unkernel settings or, while its guest network is on, by the network permission")
	}
	if cfg.Unkernel.Network.Enabled {
		perms := tools.RuntimePermissionsFromConfig(cfg)
		if previous, ok := tools.EffectiveRuntimePermissions(ctx); ok {
			perms.AllowNetworkRequests = perms.AllowNetworkRequests && previous.AllowNetworkRequests
		}
		if !perms.AllowNetworkRequests {
			return "Tool Output: " + tools.ErrorJSON("Network access is disabled for this run")
		}
	}
	var req tools.BrowserLinuxRequest
	args := browserLinuxArguments(tc.Params)
	for key := range args {
		if _, ok := browserLinuxArgumentKeys[key]; !ok {
			if len(key) > 64 {
				key = strings.ToValidUTF8(key[:64], "")
			}
			return "Tool Output: " + tools.ErrorJSON("browser_linux does not accept the argument "+key+"; use the exact lower-case names of its schema.")
		}
	}
	data, err := json.Marshal(args)
	if err != nil {
		return "Tool Output: " + tools.ErrorJSON("Invalid browser_linux arguments")
	}
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	if err = decoder.Decode(&req); err != nil {
		return "Tool Output: " + tools.ErrorJSON("Invalid browser_linux arguments")
	}
	if req.Operation == "" {
		req.Operation = tc.Operation
	}
	out, err := tools.ExecuteBrowserLinuxForTarget(ctx, dc.browserLinuxTarget, req)
	if errors.Is(err, unkernel.ErrOutcomeUnknown) {
		setToolOutcome(ctx, ToolResultUnknown)
	}
	return externalToolOutput(ctx, out)
}
