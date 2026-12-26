package agent

import (
	"path"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"

	"aurago/internal/security"
)

// What a step works on, in one line that people can read: "reads /workspace/main.go".

const agentActionTargetMax = 200 // characters

const (
	agentActionTargetPath    = "path"
	agentActionTargetCommand = "command"
	agentActionTargetQuery   = "query"
)

// AgentActionTarget is the file, the command or the search text of a step. It is part of
// the live event only. The audit log does not get it: it notes that there was a command or
// a path, never which.
type AgentActionTarget struct {
	Kind string `json:"kind"` // path, command or query
	Text string `json:"text"`
}

// agentWorkspaceTools take paths of the workspace that Code Studio shows as /workspace.
var agentWorkspaceTools = []string{"virtual_desktop_files", "virtual_desktop_apps", "virtual_desktop", "code_studio_workspace"}

// agentActionTarget returns the target of a tool call, or nil for a tool or an operation
// that has none to show. It names one argument and never the content of a file; the code
// of execute_python is content, too.
func agentActionTarget(tc ToolCall) *AgentActionTarget {
	operation := toolCallSnapshotOperation(tc)
	argument := func(value string, keys ...string) string {
		return firstNonEmptyToolString(value, toolArgString(tc.Params, keys...))
	}
	switch {
	case tc.Action == "code_studio_workspace" && operation == "run_command",
		slices.Contains([]string{"execute_shell", "execute_sudo", "execute_remote_shell", "remote_execution"}, tc.Action):
		return newAgentActionTarget(agentActionTargetCommand, argument(tc.Command, "command"))
	case tc.Action == "workspace_search", tc.Action == "file_search",
		tc.Action == "code_studio_workspace" && operation == "search",
		tc.Action == "virtual_desktop_files" && operation == "search_file", tc.Action == "virtual_desktop" && operation == "search_file":
		if text := argument(tc.Query, "query", "pattern", "glob"); text != "" {
			return newAgentActionTarget(agentActionTargetQuery, text)
		}
	}
	if !slices.Contains(agentWorkspaceTools, tc.Action) {
		return nil
	}
	file := argument(firstNonEmptyToolString(tc.Path, tc.FilePath), "path", "file_path")
	if strings.TrimSpace(file) == "" && operation != "list_files" {
		return nil
	}
	return newAgentActionTarget(agentActionTargetPath, agentWorkspacePath(file))
}

// newAgentActionTarget brings text into one line without credentials. A command ends at
// its first line: what follows is a script or the content of a file.
func newAgentActionTarget(kind, text string) *AgentActionTarget {
	// A credential can stand across the end of the first line, so it goes first.
	if kind == agentActionTargetCommand {
		text = security.RedactCommandLine(text)
	} else {
		text = security.RedactForDisplay(text)
	}
	text = strings.TrimSpace(strings.ToValidUTF8(text, "?"))
	first, _, more := strings.Cut(strings.ReplaceAll(text, "\r", "\n"), "\n")
	more = more && kind == agentActionTargetCommand
	if !more {
		first = text
	}
	first = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || unicode.Is(unicode.Cf, r) { // also what turns the direction of writing
			return ' '
		}
		return r
	}, first)
	if first = strings.Join(strings.Fields(first), " "); first == "" {
		return nil
	}
	if more {
		first += " …"
	}
	if utf8.RuneCountInString(first) > agentActionTargetMax {
		first = strings.TrimSpace(string([]rune(first)[:agentActionTargetMax-1])) + "…"
	}
	return &AgentActionTarget{Kind: kind, Text: first}
}

// agentWorkspacePath returns a path the way Code Studio shows it. A path that leads out of
// the workspace stays as the model wrote it.
func agentWorkspacePath(raw string) string {
	const root = "/workspace"
	name := strings.ReplaceAll(strings.TrimSpace(raw), `\`, "/")
	switch {
	case name == "" || name == "/" || name == ".":
		return root
	case strings.HasPrefix(name, "~") || len(name) > 1 && name[1] == ':' || slices.Contains(strings.Split(name, "/"), ".."):
		return name
	case !strings.HasPrefix(name, "/"):
		return path.Join(root, name)
	}
	return path.Clean(name)
}
