// Package commands implements the slash commands shared by the web console,
// the desktop and the chat bots. Contract: operator commands (operatorCommands)
// run only when the caller sets Context.AllowOperator: Telegram private chats,
// WhatsApp owner chats (dedicated owner DMs and the self chat), Discord DMs,
// Rocket.Chat with rocketchat.allow_operator_commands, the web console and the
// desktop chat. Mission runs require approval for the exact saved command.
package commands

import (
	"context"
	"database/sql"
	"os"
	"path/filepath"
	"strings"
	"time"

	"aurago/internal/agent"
	"aurago/internal/budget"
	"aurago/internal/config"
	"aurago/internal/i18n"
	"aurago/internal/memory"
	"aurago/internal/security"
	"aurago/internal/warnings"
)

// Context provides dependencies to commands.
type Context struct {
	STM              *memory.SQLiteMemory
	HM               *memory.HistoryManager
	Vault            *security.Vault
	InventoryDB      *sql.DB
	BudgetTracker    *budget.Tracker
	Cfg              *config.Config
	PromptsDir       string
	WarningsRegistry *warnings.Registry
	Lang             string // UI language for i18n
	SessionID        string // chat session targeted by session-scoped commands; empty means "default"
	SpeakerMode      *bool  // browser preference for /voice, nil uses the process-wide operator mode
	// AllowOperator permits commands that change host or process state
	// (vault writes, SSH inventory, restart, global modes). Telegram and
	// Discord set it only for private chats with the allow-listed owner, and
	// WhatsApp only for its owner chats (dedicated owner DMs and the self
	// chat), which the inbound filter guarantees. Rocket.Chat sets it only
	// when rocketchat.allow_operator_commands opts the shared room in. The web
	// console and the desktop chat set it for operator turns. The mission
	// scheduler uses an explicit owner approval for the exact command.
	AllowOperator bool
}

// operatorCommands change state beyond the conversation; see Context.AllowOperator.
var operatorCommands = map[string]bool{
	"sudopwd":     true,
	"addssh":      true,
	"restart":     true,
	"personality": true,
	"debug":       true,
	"voice":       true,
}

// IsOperatorCommand uses the same command name as Handle.
func IsOperatorCommand(input string) bool {
	return strings.HasPrefix(input, "/") && operatorCommands[strings.Fields(input)[0][1:]]
}

// Command defines the interface for a slash command.
type Command interface {
	Execute(args []string, ctx Context) (string, error)
	Help(lang string) string
}

var registry = make(map[string]Command)

// IsStop identifies the command that must bypass questions and the session gate.
func IsStop(input string) bool {
	parts := strings.Fields(input)
	return strings.HasPrefix(input, "/") && len(parts) > 0 && parts[0] == "/stop"
}

// Register adds a command to the registry.
func Register(name string, cmd Command) {
	registry[name] = cmd
}

// Handle processes the input if it's a command.
func Handle(input string, ctx Context) (string, bool, error) {
	if !strings.HasPrefix(input, "/") {
		return "", false, nil
	}

	parts := strings.Fields(input)
	cmdName := parts[0][1:] // Remove leading slash
	args := parts[1:]

	lang := commandLang(ctx.Lang)
	ctx.Lang = lang

	cmd, exists := registry[cmdName]
	if !exists {
		return i18n.T(lang, "backend.cmd_unknown", cmdName), true, nil
	}
	if operatorCommands[cmdName] && !ctx.AllowOperator {
		return i18n.T(lang, "backend.cmd_operator_private_only", "/"+cmdName), true, nil
	}

	result, err := cmd.Execute(args, ctx)
	return result, true, err
}

func commandLang(lang string) string {
	if strings.TrimSpace(lang) == "" {
		return "de"
	}
	return lang
}

// ResetCommand clears the chat history.
type ResetCommand struct{}

func (c *ResetCommand) Execute(args []string, ctx Context) (string, error) {
	sessionID := commandSessionID(ctx)
	if ctx.STM != nil {
		if err := ctx.STM.Clear(sessionID); err != nil {
			return "", err
		}
	}
	if sessionID == "default" && ctx.HM != nil {
		if err := ctx.HM.Clear(); err != nil {
			return "", err
		}
	}
	if sessionID == "default" {
		agent.ResetInnerVoiceState()
	}

	// Trigger C: On-Reset — run a lightweight session retrospective to generate
	// learned rules from recurring errors that were resolved during the session.
	if ctx.Cfg != nil && ctx.Cfg.Agent.AutoLearning.Enabled && ctx.STM != nil {
		go agent.RunSessionRetro(context.Background(), ctx.STM, sessionID, nil)
	}

	return i18n.T(ctx.Lang, "backend.cmd_reset_success"), nil
}

func commandSessionID(ctx Context) string {
	sessionID := strings.TrimSpace(ctx.SessionID)
	if sessionID == "" {
		return "default"
	}
	return sessionID
}

func (c *ResetCommand) Help(lang string) string {
	return i18n.T(commandLang(lang), "backend.cmd_reset_help")
}

// HelpCommand lists all available commands.
type HelpCommand struct{}

func (c *HelpCommand) Execute(args []string, ctx Context) (string, error) {
	var sb strings.Builder
	sb.WriteString(i18n.T(ctx.Lang, "backend.cmd_help_header") + "\n\n")
	for name, cmd := range registry {
		sb.WriteString("• /" + name + ": " + cmd.Help(ctx.Lang) + "\n")
	}
	return sb.String(), nil
}

func (c *HelpCommand) Help(lang string) string {
	return i18n.T(commandLang(lang), "backend.cmd_help_help")
}

// StopCommand shuts down the agent.
type StopCommand struct{}

func (c *StopCommand) Execute(args []string, ctx Context) (string, error) {
	agent.StopSession(ctx.STM, commandSessionID(ctx))
	return i18n.T(ctx.Lang, "backend.cmd_stop_success"), nil
}

func (c *StopCommand) Help(lang string) string {
	return i18n.T(commandLang(lang), "backend.cmd_stop_help")
}

// RestartCommand restarts the agent.
type RestartCommand struct{}

func (c *RestartCommand) Execute(args []string, ctx Context) (string, error) {
	go func() {
		time.Sleep(1 * time.Second)
		os.Exit(42)
	}()
	return i18n.T(ctx.Lang, "backend.cmd_restart_success"), nil
}

func (c *RestartCommand) Help(lang string) string {
	return i18n.T(commandLang(lang), "backend.cmd_restart_help")
}

// DebugCommand toggles the agent's debug mode (extra debug instructions in the system prompt).
type DebugCommand struct{}

func (c *DebugCommand) Execute(args []string, ctx Context) (string, error) {
	var enabled bool
	if len(args) > 0 {
		switch strings.ToLower(args[0]) {
		case "on", "1", "true":
			enabled = true
			agent.SetDebugMode(true)
		case "off", "0", "false":
			enabled = false
			agent.SetDebugMode(false)
		default:
			return i18n.T(ctx.Lang, "backend.cmd_debug_invalid"), nil
		}
	} else {
		// No argument: toggle
		enabled = agent.ToggleDebugMode()
	}

	if enabled {
		return i18n.T(ctx.Lang, "backend.cmd_debug_enabled"), nil
	}
	return i18n.T(ctx.Lang, "backend.cmd_debug_disabled"), nil
}

func (c *DebugCommand) Help(lang string) string {
	return i18n.T(commandLang(lang), "backend.cmd_debug_help")
}

// PersonalityCommand manages the agent's core personality.
type PersonalityCommand struct{}

func (c *PersonalityCommand) Execute(args []string, ctx Context) (string, error) {
	personalitiesDir := filepath.Join(ctx.PromptsDir, "personalities")

	if len(args) == 0 {
		// List personalities
		files, err := os.ReadDir(personalitiesDir)
		if err != nil {
			return "", err
		}

		var sb strings.Builder
		sb.WriteString(i18n.T(ctx.Lang, "backend.cmd_personality_header") + "\n\n")
		for _, f := range files {
			if !f.IsDir() && strings.HasSuffix(f.Name(), ".md") {
				name := strings.TrimSuffix(f.Name(), ".md")
				activeMarker := ""
				if name == ctx.Cfg.Personality.CorePersonality {
					activeMarker = i18n.T(ctx.Lang, "backend.cmd_personality_active")
				}
				sb.WriteString("• " + name + activeMarker + "\n")
			}
		}
		sb.WriteString("\n" + i18n.T(ctx.Lang, "backend.cmd_personality_usage"))
		return sb.String(), nil
	}

	// Switch personality
	target := strings.ToLower(args[0])
	if target == "" || strings.ContainsAny(target, ".:/\\") {
		return i18n.T(ctx.Lang, "backend.cmd_personality_not_found", target), nil
	}
	profilePath := filepath.Join(personalitiesDir, target+".md")
	info, err := os.Lstat(profilePath)
	if os.IsNotExist(err) {
		return i18n.T(ctx.Lang, "backend.cmd_personality_not_found", target), nil
	}
	if err != nil {
		return "", err
	}
	if !info.Mode().IsRegular() {
		return i18n.T(ctx.Lang, "backend.cmd_personality_not_found", target), nil
	}
	configPath := ctx.Cfg.ConfigPath
	if configPath == "" {
		configPath = "config.yaml"
	}
	if err := config.SaveCorePersonality(configPath, target); err != nil {
		return "", err
	}
	ctx.Cfg.Personality.CorePersonality = target

	return i18n.T(ctx.Lang, "backend.cmd_personality_changed", target), nil
}

func (c *PersonalityCommand) Help(lang string) string {
	return i18n.T(commandLang(lang), "backend.cmd_personality_help")
}

// VoiceCommand toggles voice output mode (TTS auto-play / voice notes).
type VoiceCommand struct{}

func (c *VoiceCommand) Execute(args []string, ctx Context) (string, error) {
	var enabled bool
	if len(args) > 0 {
		switch strings.ToLower(args[0]) {
		case "on", "1", "true":
			enabled = true
		case "off", "0", "false":
			enabled = false
		default:
			return i18n.T(ctx.Lang, "backend.cmd_voice_invalid"), nil
		}
		if ctx.SpeakerMode == nil {
			agent.SetVoiceMode(enabled)
		}
	} else if ctx.SpeakerMode != nil {
		enabled = !*ctx.SpeakerMode
	} else {
		enabled = agent.ToggleVoiceMode()
	}
	if ctx.SpeakerMode != nil {
		*ctx.SpeakerMode = enabled
	}

	if enabled {
		return i18n.T(ctx.Lang, "backend.cmd_voice_enabled"), nil
	}
	return i18n.T(ctx.Lang, "backend.cmd_voice_disabled"), nil
}

func (c *VoiceCommand) Help(lang string) string {
	return i18n.T(commandLang(lang), "backend.cmd_voice_help")
}

func init() {
	Register("reset", &ResetCommand{})
	Register("stop", &StopCommand{})
	Register("restart", &RestartCommand{})
	Register("help", &HelpCommand{})
	Register("debug", &DebugCommand{})
	Register("personality", &PersonalityCommand{})
	Register("voice", &VoiceCommand{})
}
