package agent

import (
	"context"
	"fmt"
	"strings"

	"aurago/internal/security"
	"aurago/internal/tools"
)

var sandboxExecuteCodeFunc = tools.SandboxExecuteCodeContext

// isolatedExecutionWorkspaceNote tells the model that execute_shell/execute_python
// ran in a container that cannot see the agent workspace.
const isolatedExecutionWorkspaceNote = "[Isolated sandbox: this tool runs in a temporary container without the agent workspace. Files saved with filesystem or file_editor are not visible here, and files created here are discarded. Use filesystem to read or check workspace files.]"

func dispatchShell(tc ToolCall, dc *DispatchContext) string {
	return dispatchShellWithContext(context.Background(), tc, dc)
}

func dispatchShellWithContext(ctx context.Context, tc ToolCall, dc *DispatchContext) string {
	cfg := dc.Cfg
	logger := dc.Logger
	vault := dc.Vault
	registry := dc.Registry

	switch tc.Action {
	case "execute_sandbox":
		if !cfg.Sandbox.Enabled {
			return "Tool Output: [PERMISSION DENIED] execute_sandbox is disabled (sandbox.enabled: false)."
		}
		req := decodeSandboxExecutionArgs(tc)
		if req.Code == "" {
			return "Tool Output: [EXECUTION ERROR] 'code' field is empty. Provide the source code to execute."
		}
		lang := req.Language
		if lang == "" {
			lang = "python"
		}
		if len(req.VaultKeys) > 0 || len(req.CredentialIDs) > 0 {
			return "Tool Output: [PERMISSION DENIED] Generic sandbox workers cannot receive host credentials. Use an authorized native integration."
		}
		logger.Info("LLM requested sandbox execution", "language", lang, "code_len", len(req.Code))
		result, err := sandboxExecuteCodeFunc(ctx, req.Code, lang, req.Libraries, cfg.Sandbox.TimeoutSeconds, logger)
		if err != nil {
			return fmt.Sprintf("Tool Output: [EXECUTION ERROR] sandbox: %s", security.Scrub(err.Error()))
		}
		return "Tool Output:\n" + security.Scrub(result)

	case "execute_shell":
		if !cfg.Agent.AllowShell {
			setToolOutcome(ctx, ToolResultDenied)
			return formatToolPermissionDenied("execute_shell", "runtime_permissions", "agent.allow_shell", "execute_shell is disabled in Danger Zone settings")
		}
		req := decodeShellExecutionArgs(tc)
		if strings.TrimSpace(req.Command) == "" {
			setToolOutcome(ctx, ToolResultFailed)
			return "Tool Output: [EXECUTION ERROR] 'command' is required for execute_shell."
		}
		if isDesktopChatSource(dc.MessageSource) {
			if isVirtualDesktopWorkspaceShellCommand(req.Command) || isRelativeVirtualDesktopWorkspaceShellCommand(req.Command) || isCodeStudioWorkspaceShellCommand(req.Command) {
				setToolOutcome(ctx, ToolResultDenied)
				return "Tool Output: [PERMISSION DENIED] This command targets the virtual desktop workspace. Use the virtual_desktop tool instead, for example operation read_file, search_file, read_file_excerpt, patch_file, write_file, open_app, or open_in_app with the same Apps/ or Widgets/ path."
			}
			if isHomepageDataShellCommand(req.Command) {
				setToolOutcome(ctx, ToolResultDenied)
				return "Tool Output: [PERMISSION DENIED] This command targets the homepage workspace, not a Virtual Desktop file. Use the homepage tool for homepage projects, or use virtual_desktop with an Apps/ or Widgets/ path for desktop apps."
			}
		}
		if isVirtualDesktopWorkspaceShellCommand(req.Command) {
			setToolOutcome(ctx, ToolResultDenied)
			return "Tool Output: [PERMISSION DENIED] This command targets the virtual desktop workspace. Use the virtual_desktop tool instead with operation read_file, search_file, read_file_excerpt, patch_file, write_file, open_app, or open_in_app."
		}
		if isHomepageWorkspaceShellCommand(req.Command) {
			setToolOutcome(ctx, ToolResultDenied)
			return "Tool Output: [PERMISSION DENIED] This command targets the homepage container workspace (/workspace). Use the homepage tool instead, for example homepage exec with a concrete command and project_dir/list_files/read_file/build for homepage projects. execute_shell runs in agent_workspace/workdir, not inside the homepage container."
		}
		// Block commands that access process environments (which may contain vault material).
		if reason := blockedEnvReadReason(req.Command); reason != "" {
			setToolOutcome(ctx, ToolResultDenied)
			logger.Warn("[Security] Blocked attempt to read process environment", "reason_code", reason, "command_preview", security.Scrub(Truncate(req.Command, 200)))
			return "Tool Output: [PERMISSION DENIED] Reading AURAGO_ environment variables via shell is not permitted."
		}
		logger.Info("LLM requested shell execution", "command", Truncate(req.Command, 200), "background", req.Background)
		if req.Background {
			if tools.RequiresIsolatedExecution(ctx, true) {
				task, err := tools.ScheduleIsolatedShell(ctx, req.Command)
				if err != nil {
					return fmt.Sprintf("Tool Output: [EXECUTION ERROR] starting isolated background shell: %v", err)
				}
				return isolatedBackgroundStartedOutput(task.ID)
			}
			pid, err := tools.ExecuteShellBackground(ctx, req.Command, cfg.Directories.WorkspaceDir, registry)
			if err != nil {
				setToolOutcome(ctx, ToolResultFailed)
				return fmt.Sprintf("Tool Output: [EXECUTION ERROR] starting background shell process: %v", err)
			}
			setToolOutcome(ctx, ToolResultSuccess)
			return backgroundProcessStartedOutput("Shell process", pid)
		}
		stdout, stderr, err := tools.ExecuteShell(ctx, req.Command, cfg.Directories.WorkspaceDir)
		stdout = security.Scrub(stdout)
		stderr = security.Scrub(stderr)

		var sb strings.Builder
		sb.WriteString("Tool Output:\n")
		if stdout != "" {
			sb.WriteString(fmt.Sprintf("STDOUT:\n%s\n", stdout))
		}
		if stderr != "" {
			sb.WriteString(fmt.Sprintf("STDERR:\n%s\n", stderr))
		}
		if err != nil {
			setToolOutcome(ctx, ToolResultFailed)
			sb.WriteString(fmt.Sprintf("[EXECUTION ERROR]: %s\n", security.Scrub(err.Error())))
			// Hint: shell is /bin/sh (POSIX), not bash — process substitution <(...) is not available.
			sb.WriteString("[Shell: /bin/sh (POSIX sh). Bash-specific syntax (e.g. process substitution <(...), [[ ]], arrays) is NOT available. Use POSIX-compatible alternatives.]\n")
		} else {
			setToolOutcome(ctx, ToolResultSuccess)
		}
		if tools.RequiresIsolatedExecution(ctx, true) {
			sb.WriteString(isolatedExecutionWorkspaceNote + "\n")
		}
		return sb.String()

	case "service_manager":
		if !cfg.Agent.AllowShell {
			return "Tool Output: [PERMISSION DENIED] service_manager requires shell access (agent.allow_shell: false)."
		}
		operation := stringValueFromMap(tc.Params, "operation")
		service := stringValueFromMap(tc.Params, "service")
		if operation == "" || service == "" {
			return "Tool Output: [ERROR] 'operation' and 'service' are required for service_manager."
		}
		sm := tools.NewServiceManager()
		out, err := sm.ManageServiceContext(ctx, operation, service)
		if err != nil {
			return fmt.Sprintf("Tool Output: [ERROR] %v", err)
		}
		return fmt.Sprintf("Tool Output:\n%s", out)

	case "execute_sudo":
		if !cfg.Agent.AllowShell {
			setToolOutcome(ctx, ToolResultDenied)
			return formatToolPermissionDenied("execute_sudo", "runtime_permissions", "agent.allow_shell", "execute_sudo requires shell access")
		}
		if !cfg.Agent.SudoEnabled {
			return "Tool Output: [PERMISSION DENIED] execute_sudo is not enabled in config. Set agent.sudo_enabled: true and store the sudo password in the vault as 'sudo_password'."
		}
		if cfg.Runtime.NoNewPrivileges {
			return `Tool Output: [PERMISSION DENIED] sudo is not available: the "no new privileges" flag is set on this system. Remove no-new-privileges from your container or systemd configuration to use sudo.`
		}
		if cfg.Agent.SudoUnrestricted && cfg.Runtime.ProtectSystemStrict {
			return `Tool Output: [PERMISSION DENIED] sudo_unrestricted is enabled but ProtectSystem=strict is still active in the systemd unit. System-wide writes are blocked until you update the unit and restart AuraGo. Run: sudo systemctl edit --full aurago, comment out or remove ProtectSystem=strict, then run: sudo systemctl daemon-reload && sudo systemctl restart aurago`
		}
		req := decodeSudoExecutionArgs(tc)
		if req.Command == "" {
			return "Tool Output: [EXECUTION ERROR] 'command' is required for execute_sudo"
		}
		sudoPass, vaultErr := vault.ReadSecret("sudo_password")
		if vaultErr != nil || sudoPass == "" {
			return "Tool Output: [PERMISSION DENIED] sudo password not found in vault. Store it first: {\"action\": \"secrets_vault\", \"operation\": \"store\", \"key\": \"sudo_password\", \"value\": \"<password>\"}"
		}
		logger.Info("LLM requested sudo execution", "command", Truncate(req.Command, 200))
		stdoutS, stderrS, errS := tools.ExecuteSudo(ctx, req.Command, cfg.Directories.WorkspaceDir, sudoPass)
		stdoutS = security.Scrub(stdoutS)
		stderrS = security.Scrub(stderrS)

		var sbSudo strings.Builder
		sbSudo.WriteString("Tool Output:\n")
		if stdoutS != "" {
			sbSudo.WriteString(fmt.Sprintf("STDOUT:\n%s\n", stdoutS))
		}
		if stderrS != "" {
			sbSudo.WriteString(fmt.Sprintf("STDERR:\n%s\n", stderrS))
		}
		if errS != nil {
			sbSudo.WriteString(fmt.Sprintf("[EXECUTION ERROR]: %s\n", security.Scrub(errS.Error())))
		}
		return sbSudo.String()

	case "install_package":
		if !cfg.Agent.AllowShell {
			return "Tool Output: [PERMISSION DENIED] install_package is disabled in Danger Zone settings (agent.allow_shell: false)."
		}
		req := decodeInstallPackageArgs(tc)
		logger.Info("LLM requested package installation", "package", req.Package)
		if req.Package == "" {
			return "Tool Output: [EXECUTION ERROR] 'package' is required for install_package"
		}
		stdout, stderr, err := tools.InstallPackageContext(ctx, req.Package, cfg.Directories.WorkspaceDir)

		var sb strings.Builder
		sb.WriteString("Tool Output:\n")
		if stdout != "" {
			sb.WriteString(fmt.Sprintf("STDOUT:\n%s\n", stdout))
		}
		if stderr != "" {
			sb.WriteString(fmt.Sprintf("STDERR:\n%s\n", stderr))
		}
		if err != nil {
			sb.WriteString(fmt.Sprintf("[EXECUTION ERROR]: %s\n", security.Scrub(err.Error())))
		}
		return sb.String()

	default:
		return ""
	}
}

func isHomepageWorkspaceShellCommand(command string) bool {
	command = strings.TrimSpace(command)
	if command == "" {
		return false
	}
	return strings.Contains(command, "/workspace") || strings.Contains(command, `\workspace`)
}

func isDesktopChatSource(source string) bool {
	return strings.EqualFold(strings.TrimSpace(source), "virtual_desktop_chat")
}

func isVirtualDesktopWorkspaceShellCommand(command string) bool {
	normalized := strings.ToLower(strings.ReplaceAll(strings.TrimSpace(command), "\\", "/"))
	if normalized == "" {
		return false
	}
	return strings.Contains(normalized, "agent_workspace/virtual_desktop/") ||
		strings.Contains(normalized, "/virtual_desktop/apps/") ||
		strings.Contains(normalized, "/virtual_desktop/widgets/") ||
		strings.Contains(normalized, "virtual_desktop/apps/") ||
		strings.Contains(normalized, "virtual_desktop/widgets/")
}

func isRelativeVirtualDesktopWorkspaceShellCommand(command string) bool {
	normalized := strings.ToLower(strings.ReplaceAll(strings.TrimSpace(command), "\\", "/"))
	return strings.Contains(normalized, "apps/") || strings.Contains(normalized, "widgets/")
}

func isCodeStudioWorkspaceShellCommand(command string) bool {
	normalized := strings.ToLower(strings.ReplaceAll(strings.TrimSpace(command), "\\", "/"))
	return strings.Contains(normalized, "/workspace/apps/") ||
		strings.Contains(normalized, "/workspace/widgets/") ||
		strings.Contains(normalized, " /workspace ") ||
		strings.HasSuffix(normalized, " /workspace")
}

func isHomepageDataShellCommand(command string) bool {
	normalized := strings.ToLower(strings.ReplaceAll(strings.TrimSpace(command), "\\", "/"))
	return strings.Contains(normalized, "/data/homepage/") ||
		strings.Contains(normalized, "data/homepage/")
}
