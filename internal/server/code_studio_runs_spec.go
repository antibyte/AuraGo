package server

import (
	"net/http"
	"regexp"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"
)

const (
	codeStudioRunKindRun   = "run"
	codeStudioRunKindTask  = "task"
	codeStudioRunKindTest  = "test"
	codeStudioRunKindClone = "clone"

	codeStudioRunNameLimit  = 200
	codeStudioRunEntryLimit = 200
	// codeStudioRunCommandLimit stays below the 128 KiB Linux allows for one argument.
	codeStudioRunCommandLimit = 100 << 10
	codeStudioRunEnvEntries   = 50
	codeStudioRunEnvLimit     = 32 << 10
)

var codeStudioRunRequestName = regexp.MustCompile(`^[A-Za-z0-9_-]{8,64}$`)

var codeStudioRunEnvName = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_]*$`)

func codeStudioRunRefusal(code, message string) error {
	return &codeStudioRemoteError{Status: http.StatusBadRequest, Code: code, Message: message}
}

// checkCodeStudioRunSpec returns spec with its defaults and a clean folder. An error is
// coded and never repeats a value of the environment.
func checkCodeStudioRunSpec(spec codeStudioRunSpec) (codeStudioRunSpec, error) {
	switch spec.Kind {
	case "":
		spec.Kind = codeStudioRunKindRun
	case codeStudioRunKindRun, codeStudioRunKindTask, codeStudioRunKindTest, codeStudioRunKindClone:
	default:
		return spec, codeStudioRunRefusal("invalid_kind", "kind must be run, task, test or clone.")
	}
	hasCommand := strings.TrimSpace(spec.Command) != ""
	if hasCommand == (len(spec.Argv) > 0) {
		return spec, codeStudioRunRefusal("invalid_command", "Give either a command or a list of arguments.")
	}
	size := len(spec.Command)
	for _, arg := range spec.Argv {
		size += len(arg) + 1
	}
	switch {
	case size > codeStudioRunCommandLimit:
		return spec, codeStudioRunRefusal("invalid_command", "The command is too long.")
	case strings.ContainsRune(spec.Command, 0) || slices.ContainsFunc(spec.Argv, func(arg string) bool { return strings.ContainsRune(arg, 0) }):
		return spec, codeStudioRunRefusal("invalid_command", "The command contains a null byte.")
	case !hasCommand && strings.TrimSpace(spec.Argv[0]) == "":
		return spec, codeStudioRunRefusal("invalid_command", "The first argument names the program and cannot be empty.")
	}
	folder, err := sanitizeCodeStudioPath(spec.Cwd)
	if err != nil {
		return spec, codeStudioRunRefusal("invalid_cwd", "The folder must be inside the workspace.")
	}
	spec.Cwd = folder
	if err := checkCodeStudioRunEnv(spec.Env); err != nil {
		return spec, err
	}
	if utf8.RuneCountInString(spec.Entry) > codeStudioRunEntryLimit || strings.ContainsFunc(spec.Entry, unicode.IsControl) {
		return spec, codeStudioRunRefusal("invalid_entry", "The entry can have up to 200 characters and no control characters.")
	}
	if spec.Request != "" && !codeStudioRunRequestName.MatchString(spec.Request) {
		return spec, codeStudioRunRefusal("invalid_request", "The name of the request has 8 to 64 letters, digits, dashes and underscores.")
	}
	if spec.Name = codeStudioRunName(spec.Name); spec.Name == "" {
		spec.Name = spec.Kind
	}
	return spec, nil
}

func checkCodeStudioRunEnv(env map[string]string) error {
	if len(env) > codeStudioRunEnvEntries {
		return codeStudioRunRefusal("invalid_env", "Too many environment variables.")
	}
	size := 0
	for name, value := range env {
		size += len(name) + len(value) + 2
		switch {
		case !codeStudioRunEnvName.MatchString(name):
			return codeStudioRunRefusal("invalid_env", "A variable name consists of letters, digits and underscores.")
		case strings.HasPrefix(name, "AURAGO_"):
			return codeStudioRunRefusal("invalid_env", "Variables that start with AURAGO_ are reserved.")
		case strings.ContainsRune(value, 0):
			return codeStudioRunRefusal("invalid_env", "The variable "+name+" contains a null byte.")
		}
	}
	if size > codeStudioRunEnvLimit {
		return codeStudioRunRefusal("invalid_env", "The environment variables are too long.")
	}
	return nil
}

// codeStudioRunName is one readable line of at most codeStudioRunNameLimit characters.
func codeStudioRunName(raw string) string {
	name := strings.Join(strings.FieldsFunc(strings.ToValidUTF8(raw, ""), func(r rune) bool {
		return unicode.IsSpace(r) || unicode.IsControl(r)
	}), " ")
	if utf8.RuneCountInString(name) > codeStudioRunNameLimit {
		name = string([]rune(name)[:codeStudioRunNameLimit])
	}
	return name
}

// codeStudioRunEnvironment returns the sorted names and the NAME=value entries.
func codeStudioRunEnvironment(env map[string]string) (names, entries []string) {
	names = make([]string, 0, len(env))
	for name := range env {
		names = append(names, name)
	}
	slices.Sort(names)
	for _, name := range names {
		entries = append(entries, name+"="+env[name])
	}
	return names, entries
}

// codeStudioRunArgv is what a run starts.
func codeStudioRunArgv(spec codeStudioRunSpec) []string {
	if len(spec.Argv) > 0 {
		return spec.Argv
	}
	return []string{"/bin/sh", "-c", spec.Command}
}

// codeStudioRunHasTerminal: a test gets pipes, because a terminal would wrap and colour
// output that the page reads as data.
func codeStudioRunHasTerminal(kind string) bool { return kind != codeStudioRunKindTest }
