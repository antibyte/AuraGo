package server

import (
	"context"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// Where the AI routes get their diffs from. Everything is read only, and the content of a
// file that must not leave the workspace is not even asked for.

const (
	// codeStudioAIPatchLimit bounds a patch before it is cut to what a model gets.
	codeStudioAIPatchLimit = 3 << 20
	// codeStudioAIPathBytes is how much of a command line file names may fill.
	codeStudioAIPathBytes = 60_000
	codeStudioAINewFiles  = 40
	codeStudioAISubjects  = 100
)

var (
	errCodeStudioAINothing  = &codeStudioRemoteError{Status: http.StatusConflict, Code: "ai_nothing_to_do", Message: "There are no changes to work with."}
	errCodeStudioAINoBase   = &codeStudioRemoteError{Status: http.StatusConflict, Code: "ai_no_base", Message: "There is no branch to compare with."}
	errCodeStudioAINoBranch = &codeStudioRemoteError{Status: http.StatusConflict, Code: "ai_no_branch", Message: "Switch to a branch of your own first."}
)

// readCodeStudioAIDiff reads what "git diff target..." shows, without the content of files
// that are left out. target is "--cached", a commit or two commits.
func readCodeStudioAIDiff(ctx context.Context, b codeStudioBackend, contextLines int, target ...string) ([]codeStudioAIFile, error) {
	diff := append([]string{"-c", "core.quotePath=false", "diff", "--no-ext-diff", "--no-textconv", "--no-color", "--no-relative",
		"--find-renames", "--submodule=short", "--src-prefix=a/", "--dst-prefix=b/"}, target...)
	list, err := codeStudioGitRead(ctx, b, codeStudioGitTimeout, append(slices.Clone(diff), "--raw", "--numstat", "-z", "--")...)
	if err != nil {
		return nil, err
	}
	files := parseCodeStudioAIChanges(list)
	paths, size, wanted := []string{}, 0, 0
	for _, file := range files {
		if file.Skip != "" || file.Status == 'D' {
			continue
		}
		wanted++
		paths = append(paths, file.Path)
		if file.Old != "" {
			paths = append(paths, file.Old) // or the rename would look like a new file
		}
	}
	for _, path := range paths {
		size += len(path) + 1
	}
	if wanted == 0 {
		return files, nil
	}
	if wanted == len(files) || size > codeStudioAIPathBytes {
		paths = nil
	}
	command := append([]string{"git", "-C", b.Info().Root, "--literal-pathspecs"}, diff...)
	command = append(command, "--patch", "--unified="+strconv.Itoa(contextLines), "--")
	patch, cut, err := codeStudioGitBounded(ctx, b, codeStudioAIPatchLimit, codeStudioGitTimeout, append(command, paths...)...)
	if err != nil {
		return nil, err
	}
	if patch.ExitCode != 0 {
		return nil, codeStudioGitFailure(patch)
	}
	hunks := parseCodeStudioAIPatch(patch.Output, cut)
	for i := range files {
		file := &files[i]
		if file.Skip != "" || file.Status == 'D' {
			continue
		}
		file.Hunks = hunks[file.Path]
		if len(file.Hunks) == 0 && file.Added+file.Deleted > 0 {
			file.Skip = codeStudioSkipTooLarge
			continue
		}
		file.skipByContent()
	}
	return files, nil
}

// readCodeStudioAIWorktree reads everything that is not committed: staged and unstaged
// changes together, as the files are now, and the files Git does not know yet.
func readCodeStudioAIWorktree(ctx context.Context, b codeStudioBackend, state codeStudioGitRepoState, contextLines, limit int) ([]codeStudioAIFile, error) {
	from := state.Head
	if from == "" { // no commit yet: compare with the empty tree
		tree, err := codeStudioGitRead(ctx, b, codeStudioGitTimeout, "hash-object", "-t", "tree", "--stdin")
		if err != nil {
			return nil, err
		}
		from = strings.TrimSpace(tree)
	}
	files, err := readCodeStudioAIDiff(ctx, b, contextLines, from)
	if err != nil {
		return nil, err
	}
	list, err := codeStudioGitRead(ctx, b, codeStudioGitTimeout, "ls-files", "-z", "--others", "--exclude-standard")
	if err != nil {
		return nil, err
	}
	read := 0
	for _, path := range strings.Split(list, "\x00") {
		if path == "" {
			continue
		}
		file := codeStudioAIFile{Path: path, Status: 'A'}
		if file.skipByName(); file.Skip == "" {
			if read++; read > codeStudioAINewFiles {
				file.Skip = codeStudioSkipTooLarge
			} else if file, err = readCodeStudioAINewFile(ctx, b, path, limit); err != nil {
				return nil, err
			}
		}
		files = append(files, file)
	}
	return files, nil
}

// codeStudioAIBigFile is the size from which Git does not look into a new file.
const codeStudioAIBigFile = 1 << 20

var codeStudioAIBinarySize = regexp.MustCompile(`(?m)^ .*\| +Bin 0 -> ([0-9]+) bytes$`)

// readCodeStudioAINewFile lets Git compare the file with nothing. That works from the root
// of the repository wherever it lies in the workspace, and a link is not followed: it
// could lead to any file.
func readCodeStudioAINewFile(ctx context.Context, b codeStudioBackend, path string, limit int) (codeStudioAIFile, error) {
	file := codeStudioAIFile{Path: path, Status: 'A'}
	if strings.HasSuffix(path, "/") { // another repository
		file.Skip = codeStudioSkipBinary
		return file, nil
	}
	patch, cut, err := codeStudioGitBounded(ctx, b, limit, codeStudioGitTimeout, "git", "-C", b.Info().Root, "--literal-pathspecs",
		"-c", "core.bigFileThreshold="+strconv.Itoa(codeStudioAIBigFile), "diff", "--no-index", "--no-ext-diff", "--no-textconv",
		"--no-color", "--src-prefix=a/", "--dst-prefix=b/", "--stat", "--patch", "--", "/dev/null", "./"+path)
	if err != nil {
		return file, err
	}
	head, _, _ := strings.Cut(patch.Output, "\n@@ ")
	binary := codeStudioAIBinarySize.FindStringSubmatch(head)
	size := 0
	if binary != nil {
		size, _ = strconv.Atoi(binary[1])
	}
	switch {
	case cut, size > codeStudioAIBigFile:
		file.Skip = codeStudioSkipTooLarge
	case binary != nil, patch.ExitCode > 1, strings.Contains(head, "\nnew file mode 120000"):
		file.Skip = codeStudioSkipBinary
	}
	if file.Skip != "" {
		return file, nil
	}
	for _, hunks := range parseCodeStudioAIPatch(patch.Output, false) {
		file.Hunks = hunks
		for _, hunk := range hunks {
			file.Added += len(hunk.Lines)
		}
	}
	file.skipByContent()
	return file, nil
}

// ---- branches ----

// codeStudioAIBranch is the current branch next to the one it goes to.
type codeStudioAIBranch struct {
	Remote string
	Base   string // branch name without the remote
	Head   string // name of the branch on the remote if it has one there
	From   string // the commit both have in common
	Pushed bool   // the remote has the last commit, as far as this repository knows
}

// readCodeStudioAIBranch finds the base: the wanted one, else the default branch of the
// remote, else main or master.
func readCodeStudioAIBranch(ctx context.Context, b codeStudioBackend, state codeStudioGitRepoState, wanted string) (codeStudioAIBranch, error) {
	branch := codeStudioAIBranch{Head: strings.TrimPrefix(state.Branch, "refs/heads/")}
	if state.Head == "" {
		return branch, errCodeStudioAINothing
	}
	if wanted != "" {
		if name, err := sanitizeGitRef(wanted); err != nil || name != wanted {
			return branch, errCodeStudioAINoBase
		}
	}
	remotes, err := codeStudioGitRemotes(ctx, b)
	if err != nil {
		return branch, err
	}
	upstream := ""
	if state.Branch != "" {
		output, err := codeStudioGitRead(ctx, b, codeStudioGitTimeout, "for-each-ref", "--format=%(refname)%09%(upstream:remotename)%09%(upstream:remoteref)", state.Branch)
		if err != nil {
			return branch, err
		}
		for _, line := range strings.Split(output, "\n") {
			if fields := strings.Split(line, "\t"); len(fields) == 3 && fields[0] == state.Branch && slices.Contains(remotes, fields[1]) {
				branch.Remote, upstream = fields[1], strings.TrimPrefix(fields[2], "refs/heads/")
			}
		}
	}
	switch {
	case branch.Remote != "":
	case slices.Contains(remotes, "origin"):
		branch.Remote = "origin"
	case len(remotes) > 0:
		branch.Remote = remotes[0]
	}

	// Names of the base, best first. A remote branch says more than a local copy of it.
	names := []string{"main", "master"}
	if wanted != "" {
		names = []string{wanted}
	}
	tracked := "refs/remotes/" + branch.Remote + "/"
	if branch.Remote != "" && wanted == "" {
		output, err := codeStudioGitRead(ctx, b, codeStudioGitTimeout, "for-each-ref", "--format=%(refname)%09%(symref)", tracked+"HEAD")
		if err != nil {
			return branch, err
		}
		for _, line := range strings.Split(output, "\n") {
			if name, target, _ := strings.Cut(line, "\t"); name == tracked+"HEAD" && strings.HasPrefix(target, tracked) {
				names = append([]string{strings.TrimPrefix(target, tracked)}, names...)
			}
		}
	}
	refs := []string{}
	for _, name := range names {
		if branch.Remote != "" {
			refs = append(refs, tracked+strings.TrimPrefix(name, branch.Remote+"/"))
		}
		refs = append(refs, "refs/heads/"+name)
	}
	own := []string{}
	if branch.Remote != "" && branch.Head != "" {
		own = append(own, tracked+branch.Head)
		if upstream != "" {
			own = append(own, tracked+upstream)
		}
	}
	output, err := codeStudioGitRead(ctx, b, codeStudioGitTimeout, append([]string{"for-each-ref", "--format=%(refname)%09%(objectname)"}, append(slices.Clone(refs), own...)...)...)
	if err != nil {
		return branch, err
	}
	commits := map[string]string{}
	for _, line := range strings.Split(output, "\n") {
		if name, commit, ok := strings.Cut(line, "\t"); ok {
			commits[name] = commit
		}
	}
	at := slices.IndexFunc(refs, func(ref string) bool { return commits[ref] != "" })
	if at < 0 {
		return branch, errCodeStudioAINoBase
	}
	branch.Base = strings.TrimPrefix(strings.TrimPrefix(refs[at], tracked), "refs/heads/")
	common, err := codeStudioGitOutput(ctx, b, nil, codeStudioGitTimeout, "merge-base", commits[refs[at]], state.Head)
	if err != nil {
		return branch, err
	}
	if branch.From = strings.TrimSpace(common.Output); common.ExitCode != 0 || !codeStudioGitObjectPattern.MatchString(branch.From) {
		return branch, errCodeStudioAINoBase // two histories without a common commit
	}
	// The branch can have another name on the remote. A new branch, however, often still
	// follows the one it was made from, so the other name counts only when the last commit
	// is there and the own name is not.
	for i, ref := range own {
		if commits[ref] == "" || i > 0 && (commits[own[0]] != "" || upstream == branch.Base) {
			continue
		}
		contained, err := codeStudioGitOutput(ctx, b, nil, codeStudioGitTimeout, "merge-base", "--is-ancestor", state.Head, commits[ref])
		if err != nil {
			return branch, err
		}
		if contained.ExitCode == 0 {
			branch.Head, branch.Pushed = strings.TrimPrefix(ref, tracked), true
			break
		}
	}
	return branch, nil
}

// compareLink reads the address of the remote. The address itself goes nowhere: it can
// hold a password.
func (branch codeStudioAIBranch) compareLink(ctx context.Context, b codeStudioBackend, provider string) (link, kind string, others map[string]string) {
	if branch.Remote == "" {
		return "", "", nil
	}
	remote, err := codeStudioGitRead(ctx, b, codeStudioGitTimeout, "remote", "get-url", branch.Remote)
	if err != nil {
		return "", "", nil
	}
	link, kind = codeStudioCompareURL(remote, provider, branch.Base, branch.Head)
	if kind != codeStudioHostUnknown {
		return link, kind, nil
	}
	// The host does not say what it runs. All three pages, so that the user's choice does
	// not cost a second answer of the model.
	others = map[string]string{}
	for _, choice := range []string{codeStudioHostGitHub, codeStudioHostGitLab, codeStudioHostGitea} {
		others[choice], _ = codeStudioCompareURL(remote, choice, branch.Base, branch.Head)
	}
	return "", kind, others
}

// readCodeStudioSubjects returns the first lines of the latest commits in a range.
func readCodeStudioSubjects(ctx context.Context, b codeStudioBackend, limit int, commits string) ([]string, error) {
	output, err := codeStudioGitRead(ctx, b, codeStudioGitTimeout, "log", "--no-show-signature", "--format=%s", "-z", "--max-count="+strconv.Itoa(limit), commits, "--")
	if err != nil {
		return nil, err
	}
	subjects := []string{}
	for _, subject := range strings.Split(output, "\x00") {
		if subject = codeStudioOneLine(strings.ToValidUTF8(subject, "?"), 200); subject != "" {
			subjects = append(subjects, subject)
		}
	}
	return subjects, nil
}
