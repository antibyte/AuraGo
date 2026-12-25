package server

import (
	"cmp"
	"context"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"unicode"
)

// Commit graph.

const (
	codeStudioGitGraphPage    = 200
	codeStudioGitGraphMaxPage = 500
	codeStudioGitGraphMaxSkip = 20000

	// NUL ends every field: it is the only byte that cannot be in an author or a subject.
	// The record separator only marks where a commit starts between file names.
	codeStudioGitGraphFormat = "--format=%x1e%H%x00%P%x00%an%x00%ae%x00%aI%x00%s"
)

type codeStudioGitGraphCommit struct {
	Hash    string                  `json:"hash"`
	Parents []string                `json:"parents"`
	Author  string                  `json:"author"`
	Email   string                  `json:"email"`
	Date    string                  `json:"date"`
	Subject string                  `json:"subject"`
	Refs    []codeStudioGitGraphRef `json:"refs"`
	// Only for the history of one file: its name in this commit, and before a rename.
	Path    string `json:"path,omitempty"`
	OldPath string `json:"old_path,omitempty"`
}

type codeStudioGitGraph struct {
	Status      string                     `json:"status"`
	Commits     []codeStudioGitGraphCommit `json:"commits"`
	Head        string                     `json:"head"`
	Branch      string                     `json:"branch"` // "" when HEAD is detached
	DefaultHash string                     `json:"default_hash"`
	Revision    string                     `json:"revision"` // changes with HEAD and with every ref
	More        bool                       `json:"more"`
	NextSkip    int                        `json:"next_skip"`
	// RefsTruncated: too many tags or remote branches to list, so some labels are missing.
	RefsTruncated bool `json:"refs_truncated"`
	Shallow       bool `json:"shallow"` // the older commits were not cloned
}

type codeStudioGitGraphQuery struct {
	limit, skip           int
	search, author, path  string
	branch                string // instead of scope; its full name once it is found
	headOnly, followsFile bool
}

func (q *codeStudioGitGraphQuery) parse(r *http.Request) error {
	values := r.URL.Query()
	q.limit = min(parsePositiveInt(values.Get("limit"), codeStudioGitGraphPage), codeStudioGitGraphMaxPage)
	q.skip = parsePositiveInt(values.Get("skip"), 0)
	q.search, q.author = strings.TrimSpace(values.Get("q")), strings.TrimSpace(values.Get("author"))
	for _, text := range []string{q.search, q.author} {
		// Git reads a line break as a second pattern.
		if len(text) > 200 || strings.ContainsFunc(text, unicode.IsControl) {
			return codeStudioGitError(http.StatusBadRequest, "invalid_request", "The search text is not valid.")
		}
	}
	if q.skip > codeStudioGitGraphMaxSkip {
		return codeStudioGitError(http.StatusBadRequest, "git_graph_end", "The history view ends here. Search for older commits.")
	}
	switch values.Get("scope") {
	case "", "all":
	case "head":
		q.headOnly = true
	default:
		return codeStudioGitError(http.StatusBadRequest, "invalid_request", "scope must be all or head.")
	}
	if q.branch = values.Get("branch"); q.branch != "" && values.Get("scope") != "" {
		return codeStudioGitError(http.StatusBadRequest, "invalid_request", "Name a scope or a branch.")
	}
	if raw := values.Get("path"); raw != "" {
		rel, err := codeStudioGitCodedPath(r, raw)
		if err != nil {
			return err
		}
		q.path, q.headOnly = rel, q.branch == ""
	}
	return nil
}

// handleGitGraph is GET /api/code-studio/git/graph?limit=&skip=&q=&author=&path=&scope=&branch=.
// With a branch it has the commits of this one, and the labels of all.
func (h codeStudioHandlers) handleGitGraph(w http.ResponseWriter, r *http.Request) {
	if !h.permit(w, r, http.MethodGet, desktopScopeRead, desktopRead) {
		return
	}
	var query codeStudioGitGraphQuery
	if err := query.parse(r); err != nil {
		h.writeGitError(w, r, err)
		return
	}
	b, err := h.gitBackendFor(r)
	if err != nil {
		h.writeGitError(w, r, err)
		return
	}
	graph, err := readCodeStudioGitGraph(r.Context(), b, query)
	if err != nil {
		h.writeGitError(w, r, err)
		return
	}
	writeJSON(w, graph)
}

func readCodeStudioGitGraph(ctx context.Context, b codeStudioBackend, query codeStudioGitGraphQuery) (codeStudioGitGraph, error) {
	graph := codeStudioGitGraph{Status: "ok", Commits: []codeStudioGitGraphCommit{}, NextSkip: query.skip}
	state, err := codeStudioGitState(ctx, b)
	if err != nil {
		return graph, err
	}
	refs, err := readCodeStudioGitRefs(ctx, b, state)
	if err != nil {
		return graph, err
	}
	graph.Head, graph.Branch = state.Head, strings.TrimPrefix(state.Branch, "refs/heads/")
	graph.DefaultHash, graph.Revision, graph.RefsTruncated = refs.defaultHash, refs.revision, refs.truncated
	graph.Shallow = state.Shallow
	if query.headOnly {
		graph.DefaultHash = state.Head
	}
	if query.branch != "" {
		if graph.DefaultHash, err = query.findBranch(ctx, b); err != nil {
			return graph, err
		}
	}
	if state.Head == "" && (query.headOnly || len(refs.byCommit) == 0) {
		return graph, nil
	}
	var match *codeStudioGitGraphCommit
	if codeStudioGitHashPattern.MatchString(query.search) {
		if match, err = codeStudioGitGraphMatch(ctx, b, query.search, query.branch); err != nil {
			return graph, err
		}
	}
	if query.path != "" {
		if query.followsFile, err = codeStudioGitGraphFollows(ctx, b, cmp.Or(query.branch, "HEAD"), query.path); err != nil {
			return graph, err
		}
	}
	output, err := codeStudioGitRead(ctx, b, codeStudioGitTimeout, query.logArgs(state.Head != "")...)
	if err != nil {
		return graph, err
	}
	commits, err := parseCodeStudioGitGraph(output, query)
	if err != nil {
		return graph, err
	}
	if len(commits) > query.limit {
		commits, graph.More = commits[:query.limit], true
	}
	graph.NextSkip += len(commits)
	// "added" is a word and can also be the start of a hash. Show that commit first, then
	// the messages that contain the word, and the commit never twice.
	if match != nil && query.skip == 0 {
		graph.Commits = append(graph.Commits, *match)
	}
	for _, commit := range commits {
		if match == nil || commit.Hash != match.Hash {
			graph.Commits = append(graph.Commits, commit)
		}
	}
	for i := range graph.Commits {
		if graph.Commits[i].Refs = refs.byCommit[graph.Commits[i].Hash]; graph.Commits[i].Refs == nil {
			graph.Commits[i].Refs = []codeStudioGitGraphRef{}
		}
	}
	return graph, nil
}

// findBranch puts the full name of the branch into the query and returns its last commit.
func (q *codeStudioGitGraphQuery) findBranch(ctx context.Context, b codeStudioBackend) (string, error) {
	ref, err := findCodeStudioGitRef(ctx, b, q.branch, "refs/heads/", "refs/remotes/")
	if err == nil && ref == "" {
		err = codeStudioGitError(http.StatusNotFound, "git_branch_not_found", "This branch does not exist.")
	}
	if err != nil {
		return "", err
	}
	q.branch = ref
	hash, err := codeStudioGitRead(ctx, b, codeStudioGitTimeout, "rev-parse", "--verify", "--quiet", ref+"^{commit}")
	return strings.TrimSpace(hash), err
}

func (q codeStudioGitGraphQuery) logArgs(hasHead bool) []string {
	args := []string{"log", "-z", "--no-color", "--no-decorate", "--no-show-signature", "--encoding=UTF-8",
		"--max-count=" + strconv.Itoa(q.limit+1), "--skip=" + strconv.Itoa(q.skip), codeStudioGitGraphFormat}
	if q.search != "" || q.author != "" {
		args = append(args, "--fixed-strings", "--regexp-ignore-case")
	}
	if q.search != "" {
		args = append(args, "--grep="+q.search)
	}
	if q.author != "" {
		args = append(args, "--author="+q.author)
	}
	if q.path == "" {
		args = append(args, "--date-order")
	}
	if q.followsFile {
		args = append(args, "--follow", "--name-status")
	}
	switch {
	case q.branch != "":
		args = append(args, q.branch)
	case hasHead:
		args = append(args, "HEAD")
	}
	if !q.headOnly && q.branch == "" {
		args = append(args, "--branches", "--tags", "--remotes")
	}
	args = append(args, "--")
	if q.path != "" {
		args = append(args, q.path)
	}
	return args
}

// parseCodeStudioGitGraph reads the fields of codeStudioGitGraphFormat and, for one file,
// the --name-status fields that follow each commit.
func parseCodeStudioGitGraph(output string, query codeStudioGitGraphQuery) ([]codeStudioGitGraphCommit, error) {
	commits := []codeStudioGitGraphCommit{}
	fields := strings.Split(output, "\x00")
	path := query.path
	for i := 0; i < len(fields); {
		if fields[i] == "" {
			i++
			continue
		}
		hash, ok := strings.CutPrefix(fields[i], "\x1e")
		if !ok || !codeStudioGitObjectPattern.MatchString(hash) || i+5 >= len(fields) {
			return nil, codeStudioGitFailure(codeStudioExecResult{Output: "unexpected log output"})
		}
		commit := codeStudioGitGraphCommit{Hash: hash, Parents: strings.Fields(fields[i+1]), Author: fields[i+2],
			Email: fields[i+3], Date: fields[i+4], Subject: fields[i+5]}
		i += 6
		if query.followsFile {
			// A merge lists no file. It keeps the name of the commit before it in the list.
			commit.Path = path
			for i < len(fields) && !strings.HasPrefix(fields[i], "\x1e") {
				status := strings.TrimPrefix(fields[i], "\n")
				i++
				if status == "" || i >= len(fields) {
					continue
				}
				if (status[0] == 'R' || status[0] == 'C') && i+1 < len(fields) {
					commit.OldPath = fields[i]
					i++
				}
				commit.Path = fields[i]
				i++
			}
			if path = commit.Path; commit.OldPath != "" {
				path = commit.OldPath
			}
		}
		commits = append(commits, commit)
	}
	return commits, nil
}

// codeStudioGitGraphMatch finds the commit a search text names, nil when it names none or
// one that is not on the branch.
func codeStudioGitGraphMatch(ctx context.Context, b codeStudioBackend, text, branch string) (*codeStudioGitGraphCommit, error) {
	hash, _, err := codeStudioGitCommitOf(ctx, b, text)
	if errors.Is(err, errCodeStudioGitRefNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if branch != "" {
		result, err := codeStudioGitOutput(ctx, b, nil, codeStudioGitTimeout, "merge-base", "--is-ancestor", hash, branch)
		if err != nil || result.ExitCode != 0 {
			return nil, err
		}
	}
	output, err := codeStudioGitRead(ctx, b, codeStudioGitTimeout, "log", "-z", "--no-color", "--no-show-signature", "--encoding=UTF-8",
		"--no-walk", codeStudioGitGraphFormat, hash, "--")
	if err != nil {
		return nil, err
	}
	commits, err := parseCodeStudioGitGraph(output, codeStudioGitGraphQuery{})
	if err != nil || len(commits) == 0 {
		return nil, err
	}
	return &commits[0], nil
}

// codeStudioGitGraphFollows reports whether renames can be followed: Git does that for one
// file, not for a folder. A deleted file is followed as well.
func codeStudioGitGraphFollows(ctx context.Context, b codeStudioBackend, commit, rel string) (bool, error) {
	output, err := codeStudioGitRead(ctx, b, codeStudioGitTimeout, "ls-tree", "-d", "-z", commit, "--", rel)
	return err == nil && !strings.Contains(output, " tree "), err
}
