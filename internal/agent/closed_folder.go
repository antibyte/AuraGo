package agent

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"aurago/internal/tools"
)

// ShellAndPythonTools run programs of their own. What a program opens cannot be seen in its
// arguments, so they are the known limit of a closed folder.
var ShellAndPythonTools = []string{"execute_shell", "execute_python", "execute_sandbox", "execute_sudo", "execute_remote_shell", "remote_execution",
	"run_tool", "execute_skill", "run_agent_skill_script"}

// desktopServiceTools reach the desktop only through its service, which has guards of its own.
// Everything else must not touch a closed folder. A tool belongs here only if none of its
// paths goes through secureResolve or the file functions of the system.
var desktopServiceTools = []string{"virtual_desktop", "virtual_desktop_files", "virtual_desktop_apps", "virtual_desktop_widgets",
	"virtual_desktop_app_install", "code_studio_workspace", "desktop_notes"}

// skillsInsideAuraGo are the skills that execute_skill runs itself instead of with Python.
var skillsInsideAuraGo = []string{"web_scraper", "wikipedia_search", "ddg_search", "virustotal_scan", "golangci_lint", "brave_search",
	"paperless", "paperless_ngx", "git_backup_restore", "google_workspace", "pdf_extractor"}

// textArguments hold words for people, a program or a model. Such a text may mention a path.
// It only counts as one if all of it is the name of something that is there.
var textArguments = func() map[string]bool {
	names := map[string]bool{}
	for _, name := range strings.Fields(`_todo query search_query title content description text text1 text2 reason message body prompt
		negative_prompt learning_reason topic subject note notes task_prompt task goal old new old_text new_text html instruction
		instructions agent_instruction question problem purpose quote search summary caption comment answer lyrics abstract
		acceptance_criteria information context_hints code find replace replacement marker fact alt label rationale prepend_text
		append_text watermark_text documentation csv notebook_json`) {
		names[name] = true
	}
	return names
}()

// checkClosedFolder refuses a call with a path into a folder that is closed for this run,
// see tools.ClosedFolder. It runs before anything else can happen to the call: an approved
// action is executed later and without the limits of the turn.
func checkClosedFolder(ctx context.Context, tc ToolCall, dc *DispatchContext) *ToolDispatchResult {
	check := tools.ClosedFolderFrom(ctx)
	if check == nil || dc == nil || dc.Cfg == nil || mayUseClosedFolder(tc) {
		return nil
	}
	refuse := func(named, file string) *ToolDispatchResult {
		return actionPolicyRefusal("closed_folder", check.Answer(named, file), ToolResultDenied)
	}
	if usesHomepageFolder(tc.Action) && check.InHomepages(dc.Cfg) {
		return refuse(dc.Cfg.Homepage.WorkspacePath, "")
	}
	raw, err := json.Marshal(tc)
	var arguments map[string]any
	if err != nil || json.Unmarshal(raw, &arguments) != nil {
		return actionPolicyRefusal("invalid_arguments", "The arguments of this call cannot be read.", ToolResultDenied)
	}
	whole := takesWholeFolder(tc)
	var refusal *ToolDispatchResult
	eachArgument(arguments, func(name, value string) bool {
		text := textArguments[strings.ToLower(name)]
		if file, found := check.Find(dc.Cfg, value, text); found {
			refusal = refuse(value, file)
		} else if whole && !text && check.Encloses(dc.Cfg, value) {
			refusal = refuse(value, "")
		} else if !text {
			for _, piece := range pathsInArgument(value) {
				if file, found := check.Find(dc.Cfg, piece, false); found {
					refusal = refuse(piece, file)
					break
				}
			}
		}
		return refusal == nil
	})
	return refusal
}

func mayUseClosedFolder(tc ToolCall) bool {
	if tc.Action == "execute_skill" {
		name, _ := requestedSkill(tc)
		return !slices.Contains(skillsInsideAuraGo, name)
	}
	return slices.Contains(ShellAndPythonTools, tc.Action) || slices.Contains(desktopServiceTools, tc.Action)
}

// requestedSkill returns the skill of an execute_skill call and the arguments it was given.
func requestedSkill(tc ToolCall) (name string, args map[string]interface{}) {
	args = tc.SkillArgs
	if args == nil {
		args = tc.Params
	}
	if len(args) == 0 {
		args = synthesizeExecuteSkillArgs(tc)
	}
	name = tc.Skill
	for _, key := range []string{"skill", "skill_name", "name", "tool"} {
		if name != "" {
			break
		}
		name, _ = args[key].(string) // models put the name in there too
	}
	return strings.TrimSuffix(name, ".py"), args
}

func usesHomepageFolder(action string) bool {
	return strings.HasPrefix(action, "homepage") || strings.HasPrefix(action, "here_now") || action == "netlify" || action == "vercel"
}

// takesWholeFolder reports calls that work on a folder with all that is in it and cannot
// leave a part of it out.
func takesWholeFolder(tc ToolCall) bool {
	switch tc.Action {
	case "golangci_lint", "execute_skill":
		return true
	case "filesystem":
		operation := strings.ToLower(decodeFilesystemArgs(tc).Operation)
		return slices.ContainsFunc([]string{"delete", "remove", "move", "rename"}, func(part string) bool { return strings.Contains(operation, part) })
	}
	return false
}

// eachArgument calls visit for every text in value until it returns false. name is the last
// name on the way there.
func eachArgument(value any, visit func(name, value string) bool) {
	var walk func(name string, value any) bool
	walk = func(name string, value any) bool {
		switch value := value.(type) {
		case string:
			if !visit(name, value) {
				return false
			}
			// Lists and objects also come as JSON in a text.
			var inner any
			if text := strings.TrimSpace(value); !textArguments[strings.ToLower(name)] && (strings.HasPrefix(text, "[") || strings.HasPrefix(text, "{")) &&
				json.Unmarshal([]byte(text), &inner) == nil {
				return walk(name, inner)
			}
		case []any:
			for _, item := range value {
				if !walk(name, item) {
					return false
				}
			}
		case map[string]any:
			for key, item := range value {
				if !walk(key, item) {
					return false
				}
				// Files can come as an object of names and contents. A plain word is the name of an argument.
				if strings.ContainsAny(key, `/\`) && !visit("", key) {
					return false
				}
			}
		}
		return true
	}
	walk("", value)
}

// pathsInArgument returns the paths in an argument that holds more than one thing, such as
// "up -f ../x/compose.yml", "source=../x,target=/x" or "../x:/data:ro".
func pathsInArgument(value string) []string {
	var found []string
	add := func(piece string) {
		if piece != value && (strings.ContainsRune(piece, '/') || strings.ContainsRune(piece, filepath.Separator) || strings.Contains(piece, "..")) {
			found = append(found, piece)
		}
	}
	for _, piece := range strings.FieldsFunc(value, func(r rune) bool { return strings.ContainsRune(" \t\r\n,;|&\"'`<>()=@", r) }) {
		add(piece)
		for i, r := range piece {
			if r == ':' {
				add(piece[:i])
				add(piece[i+1:])
			}
		}
	}
	return found
}

// closedPathInComposeFile looks for a path into the folder in the text of a Compose file.
// Files that it includes or reads variables from do not show up in the resolved model.
func closedPathInComposeFile(closed *tools.ClosedFolderCheck, composeFile string) (named, file string, found bool) {
	if closed == nil {
		return "", "", false
	}
	text, err := os.ReadFile(composeFile)
	if err != nil {
		return "", "", false
	}
	for _, piece := range pathsInArgument(string(text)) {
		path := filepath.FromSlash(piece)
		if !filepath.IsAbs(path) {
			path = filepath.Dir(composeFile) + string(filepath.Separator) + path
		}
		if file, found = closed.Locate(path); found {
			return piece, file, true
		}
	}
	return "", "", false
}
