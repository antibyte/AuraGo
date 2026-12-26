package server

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"io/fs"
	"path"
	"regexp"
	"slices"
	"strings"
	"time"

	"aurago/internal/codehistory"
	"aurago/internal/desktop"
	"aurago/internal/fileutil"
	"aurago/internal/tools"
)

// The agent of Code Studio does not get the content of files with credentials: a text in
// the workspace could ask it to send them somewhere. The file tools keep this rule for the
// SSH workspaces (codeStudioAgentWorkspace) and, during a turn, for the local one
// (codeStudioSecretGuard). A shell command can still print such a file; no rule here
// covers that, and no text may claim it.

// codeStudioSecretGuard keeps the rule for the files of the desktop.
type codeStudioSecretGuard struct{}

var _ desktop.ContentGuard = codeStudioSecretGuard{}

func (codeStudioSecretGuard) CheckRead(file string, content []byte) error {
	if !codehistory.HoldsCredentials(file, content) {
		return nil
	}
	message := file + " can hold credentials, so its content stays on the computer. Do not try to read it in another way."
	if names := codehistory.VariableNames(file, content); len(names) > 0 {
		message += " It sets these variables (without their values): " + codeStudioNameList(names, codeStudioVariablesShown) + "."
	}
	return errors.New(message + " If you need something from it, ask the user to paste just that part. For a change, show the user the lines to edit.")
}

func (codeStudioSecretGuard) CheckReplace(file string, content []byte) error {
	if !codehistory.HoldsCredentials(file, content) {
		return nil
	}
	return errors.New(file + " already exists and can hold credentials that you cannot see. Writing it would destroy them, so nothing was changed. " +
		"Show the user the lines to add or edit, and do not delete the file to write it again.")
}

// CheckDelete refuses to delete a file with credentials, alone or with a folder around it.
// The local history never keeps such a file. The checkpoint of the turn does, but only for
// some days, not for every turn and not beyond its limits. The user can still delete it.
func (codeStudioSecretGuard) CheckDelete(path string, walk func(visit func(desktop.DeletedFile) error) error) error {
	var secret []string // a folder in which everything counts is one of them
	reads, bytes := 0, int64(0)
	err := walk(func(file desktop.DeletedFile) error {
		if file.Folder {
			if codeStudioInstalledDir.MatchString(file.Path + "/") {
				return fs.SkipDir
			}
			return nil
		}
		limit := int64(codeStudioSecretDeleteBytes)
		if file.Path != path {
			limit = codeStudioSecretDeleteFile
			// The names always decide. For the contents there is a limit: the desktop waits.
			if !codehistory.IsSensitivePath(file.Path) {
				if codeStudioBinaryName.MatchString(file.Path) || file.Size > limit || reads == codeStudioSecretDeleteReads || bytes+file.Size > codeStudioSecretDeleteBytes {
					return nil
				}
				reads, bytes = reads+1, bytes+file.Size
			}
		}
		content, err := file.Read(limit)
		if err != nil { // too large, or not readable
			content = []byte("?")
		}
		if !codehistory.HoldsCredentials(file.Path, content) {
			return nil
		}
		if name := codeStudioSecretFolder(file.Path); !slices.Contains(secret, name) {
			secret = append(secret, name)
		}
		if len(secret) > codeStudioSecretsNamed {
			return fs.SkipAll
		}
		return nil
	})
	if err != nil || len(secret) == 0 {
		return err
	}
	if codeStudioPathBelow(path, secret[0]) {
		return errors.New(path + " can hold credentials, and the history does not keep a copy of it. So it was not deleted. " +
			"Ask the user to delete it if it is not needed any more, and do not try it in another way.")
	}
	names := strings.Join(secret[:min(len(secret), codeStudioSecretsNamed)], ", ")
	if len(secret) > codeStudioSecretsNamed {
		names += " and more"
	}
	if strings.Contains("/"+names+",", "/.git,") {
		names += " (.git also has the commits of the project)"
	}
	return errors.New(path + " has files that can hold credentials, and the history does not keep a copy of them: " + names + ". So nothing was deleted or replaced. " +
		"Delete only other files, or ask the user to delete the folder. Do not try it in another way.")
}

// codeStudioInstalledDir recognises the folders that a command fills and can fill again. Test
// keys are common in there. Unlike codeStudioMadeDir it has no name such as "build", which
// can be a folder of the user.
var codeStudioInstalledDir = regexp.MustCompile(`(?:^|/)(?:node_modules|bower_components|vendor|venv|\.venv|\.tox|site-packages|__pycache__|\.next|\.nuxt|\.cache)/`)

// codeStudioSecretFolder returns the outermost folder of file in which everything counts as
// sensitive, such as .ssh or .git, or file itself.
func codeStudioSecretFolder(file string) string {
	for i, r := range file {
		if r == '/' && codehistory.IsSensitivePath(file[:i]+"/x") {
			return file[:i]
		}
	}
	return file
}

const (
	codeStudioVariablesShown = 100
	codeStudioSecretsNamed   = 5 // of the files that are in the way of a deletion
	// The files of a folder that have to be read before it is deleted.
	codeStudioSecretDeleteReads = 5000
	codeStudioSecretDeleteFile  = 1 << 20
	codeStudioSecretDeleteBytes = 64 << 20
	// The files of a search that have to be read because their content decides. More of
	// them are left out unread.
	codeStudioSecretReads     = 40
	codeStudioSecretFileBytes = 4 << 20
	codeStudioSecretScanTime  = 20 * time.Second
	codeStudioSecretArgsBytes = 48 << 10 // of one command; Linux allows 128 KiB
)

func codeStudioNameList(names []string, most int) string {
	if len(names) > most {
		return strings.Join(names[:most], ", ") + fmt.Sprintf(" and %d more", len(names)-most)
	}
	return strings.Join(names, ", ")
}

// checkRead refuses the content of a file of the workspace. A link with a harmless name
// can lead to it, so the real path counts as well.
func (w codeStudioAgentWorkspace) checkRead(ctx context.Context, vpath string, content []byte) error {
	name := codeStudioRelativePath(vpath)
	if err := (codeStudioSecretGuard{}).CheckRead(name, content); err != nil {
		return err
	}
	probe, err := w.backend.Probe(ctx, vpath)
	if err != nil {
		return err
	}
	if probe.Path != vpath && codehistory.HoldsCredentials(probe.Path, content) {
		return fmt.Errorf("%s is a link. %w", name, codeStudioSecretGuard{}.CheckRead(codeStudioRelativePath(probe.Path), content))
	}
	return nil
}

// checkReplace refuses to write over a file that checkRead would not show. A new file is
// no problem, whatever its name is.
func (w codeStudioAgentWorkspace) checkReplace(ctx context.Context, vpath string) error {
	probe, err := w.backend.Probe(ctx, vpath)
	if rejected := (codeStudioProbeRejection{}); errors.As(err, &rejected) {
		return nil // no file is there; what else it is, Write says itself
	}
	if err != nil {
		return err
	}
	if fileutil.InGitFolder(probe.Path) {
		return desktop.ErrAgentGitFolder
	}
	content, err := w.backend.Read(ctx, vpath, codeStudioSecretFileBytes)
	if err != nil { // too large, or not readable
		content = []byte("?")
	}
	for _, file := range []string{vpath, probe.Path} {
		if err := (codeStudioSecretGuard{}).CheckReplace(codeStudioRelativePath(file), content); err != nil {
			return err
		}
	}
	return nil
}

// ---- search ----

// codeStudioSecretScope is the place of a search. real is what it is without links.
type codeStudioSecretScope struct{ vpath, real string }

// sensitive reports whether the name of a file below the scope is enough to leave it out.
func (s codeStudioSecretScope) sensitive(vpath string) bool {
	return codehistory.IsSensitivePath(vpath) || codehistory.IsSensitivePath(s.real+strings.TrimPrefix(vpath, s.vpath))
}

func (w codeStudioAgentWorkspace) secretScope(ctx context.Context, vpath string) (codeStudioSecretScope, error) {
	scope := codeStudioSecretScope{vpath, vpath}
	remote, ok := w.backend.(*codeStudioSSHBackend)
	if vpath == codeStudioWorkspaceRoot || !ok {
		return scope, nil
	}
	target, err := remote.remote(vpath)
	if err != nil {
		return scope, err
	}
	err = remote.sftpDo(ctx, true, func(files codeStudioSFTP) error {
		root, err := remote.realRoot(files)
		if err != nil {
			return err
		}
		real, err := files.RealPath(target)
		if err != nil {
			return codeStudioSFTPError(err, codeStudioRelativePath(vpath))
		}
		if scope.real, err = codeStudioVirtualPath(root, real); err != nil {
			return codeStudioProbeRejection{message: "path is outside the workspace"}
		}
		return nil
	})
	return scope, err
}

// withoutSecrets takes the matches in files with credentials out of a result and adds which
// files that were. Files with a telling name count whether or not they match: otherwise a
// search could guess a password letter by letter.
func (w codeStudioAgentWorkspace) withoutSecrets(ctx context.Context, scope codeStudioSecretScope, opts codeStudioSearchOptions, found *tools.CodeStudioWorkspaceFound) error {
	var files []string
	for _, match := range found.Matches {
		if !slices.Contains(files, match.Path) && !scope.sensitive(match.Path) {
			files = append(files, match.Path)
		}
	}
	secret, err := w.secretsAmong(ctx, files)
	if err != nil {
		return err
	}
	found.Matches = slices.DeleteFunc(found.Matches, func(match tools.CodeStudioWorkspaceMatch) bool {
		return scope.sensitive(match.Path) || slices.Contains(secret, match.Path)
	})
	named, complete := w.secretNames(ctx, scope, opts)
	found.Withheld, found.WithheldMore = append(named, secret...), !complete
	slices.SortFunc(found.Withheld, func(a, b string) int {
		return cmp.Or(strings.Count(a, "/")-strings.Count(b, "/"), strings.Compare(a, b))
	})
	return nil
}

// secretsAmong returns the files with ordinary names whose content is not for the agent.
func (w codeStudioAgentWorkspace) secretsAmong(ctx context.Context, files []string) ([]string, error) {
	var check []string // have to be read
	for rest := files; len(rest) > 0; {
		argv, size := []string{"/bin/sh", "-c", `exec grep -lsE --null -e "$0" -- "$@" 2>/dev/null`, codehistory.PrivateKeyPattern}, 0
		for len(rest) > 0 && (size == 0 || size+len(rest[0]) < codeStudioSecretArgsBytes) {
			argv, size, rest = append(argv, "./"+codeStudioRelativePath(rest[0])), size+len(rest[0]), rest[1:]
		}
		result, err := w.backend.Exec(ctx, argv, codeStudioWorkspaceRoot, nil, codeStudioSecretScanTime)
		if err != nil {
			return nil, err
		}
		if result.ExitCode > 2 {
			return nil, errors.New("the search could not check the files for credentials")
		}
		check = append(check, codeStudioNullPaths(result.Output)...)
	}
	for _, file := range files {
		if codehistory.MayHoldLogin(file) && !slices.Contains(check, file) {
			check = append(check, file)
		}
	}
	var secret []string
	for i, file := range check {
		if i < codeStudioSecretReads {
			content, err := w.backend.Read(ctx, file, codeStudioSecretFileBytes)
			if err == nil && !codehistory.HoldsCredentials(file, content) {
				continue
			}
		}
		secret = append(secret, file)
	}
	return secret, nil
}

// secretNames lists the files of the search whose name is enough. complete is false if
// there can be more.
func (w codeStudioAgentWorkspace) secretNames(ctx context.Context, scope codeStudioSecretScope, opts codeStudioSearchOptions) (names []string, complete bool) {
	folders, files, paths := codehistory.SensitiveNames()
	for _, segment := range strings.Split(strings.ToLower(scope.real), "/") {
		if segment == ".git" || slices.Contains(folders, segment) {
			return []string{scope.vpath}, true
		}
	}
	either := func(test string, patterns []string) string {
		tests := make([]string, len(patterns))
		for i, pattern := range patterns {
			tests[i] = test + " " + shellQuote(pattern)
		}
		return strings.Join(tests, " -o ")
	}
	script := `exec find "$0" -type d -name .git -prune -o -type d \( ` + either("-iname", folders) + ` \) -prune -print0 -o ! -type d \( ` +
		either("-iname", files) + " -o " + either("-path", paths) + ` \) -print0 2>/dev/null`
	result, err := w.backend.Exec(ctx, []string{"/bin/sh", "-c", script, "./" + codeStudioRelativePath(scope.real)}, codeStudioWorkspaceRoot, nil, codeStudioSecretScanTime)
	if err != nil {
		return nil, false
	}
	for _, name := range codeStudioNullPaths(result.Output) {
		name = scope.vpath + strings.TrimPrefix(name, scope.real)
		if scope.sensitive(name) && codeStudioSearchTakes(scope, opts, name) {
			names = append(names, name)
		}
	}
	// find also ends with an error after a folder it must not open.
	return names, len(result.Output) < codeStudioExecLimit(ctx) && (result.ExitCode == 0 || result.Output != "")
}

// codeStudioNullPaths reads the paths that a command in the workspace wrote with a NUL
// after each. One that was cut off is dropped.
func codeStudioNullPaths(output string) []string {
	var paths []string
	for name, rest, ok := strings.Cut(output, "\x00"); ok; name, rest, ok = strings.Cut(rest, "\x00") {
		paths = append(paths, path.Join(codeStudioWorkspaceRoot, name))
	}
	return paths
}

// codeStudioSearchTakes reports whether the filters of a search let a file through.
func codeStudioSearchTakes(scope codeStudioSecretScope, opts codeStudioSearchOptions, vpath string) bool {
	matches := func(pattern, name string) bool {
		ok, err := path.Match(pattern, name)
		return ok || err != nil
	}
	if include := sanitizeCodeStudioGlob(opts.Include); include != "" && !matches(include, path.Base(vpath)) {
		return false
	}
	if exclude := sanitizeCodeStudioExclude(opts.Exclude); exclude != "" {
		for _, segment := range strings.Split(strings.TrimPrefix(vpath, scope.vpath+"/"), "/") {
			if ok, err := path.Match(exclude, segment); ok && err == nil {
				return false
			}
		}
	}
	return true
}
