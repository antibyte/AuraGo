package server

import (
	"context"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// Search of a repository with git grep: tracked and new files, without ignored ones.

const (
	codeStudioGitSearchBytes   = 2 << 20
	codeStudioGitSearchPreview = 1000
)

func codeStudioGitSearchArgs(b codeStudioBackend, opts codeStudioSearchOptions) []string {
	// These settings would add fields to a line or change what the pattern means.
	args := []string{"git", "-C", b.Info().Root, "-c", "grep.column=false", "-c", "grep.fullName=false", "-c", "grep.patternType=default",
		"grep", "-z", "-n", "-I", "--no-color", "--untracked", "--no-recurse-submodules"}
	if opts.Regex {
		args = append(args, "-E")
	} else {
		args = append(args, "-F")
	}
	if !opts.CaseSensitive {
		args = append(args, "-i")
	}
	if opts.WholeWord {
		args = append(args, "-w")
	}
	args = append(args, "-e", opts.Query, "--")
	// File name patterns need pathspec magic, so this command runs without the global
	// --literal-pathspecs and marks the folder as literal itself.
	rel := strings.TrimSuffix(strings.TrimPrefix(opts.Path+"/", codeStudioGitVirtualPath(b, "")), "/")
	include, exclude := sanitizeCodeStudioGlob(opts.Include), sanitizeCodeStudioExclude(opts.Exclude)
	switch {
	case include != "" && rel != "":
		args = append(args, ":(glob)"+codeStudioGitGlobEscaper.Replace(rel)+"/**/"+include)
	case include != "":
		args = append(args, ":(glob)**/"+include)
	case rel != "":
		args = append(args, ":(literal)"+rel)
	default:
		args = append(args, ".")
	}
	if exclude != "" {
		args = append(args, ":(exclude,glob)**/"+exclude, ":(exclude,glob)**/"+exclude+"/**")
	}
	return args
}

var codeStudioGitGlobEscaper = strings.NewReplacer(`\`, `\\`, `*`, `\*`, `?`, `\?`, `[`, `\[`)

// codeStudioGitSearch is codeStudioBackend.Search with source=git, the same for every backend.
func codeStudioGitSearch(ctx context.Context, b codeStudioBackend, opts codeStudioSearchOptions) ([]codeStudioSearchResult, bool, error) {
	result, cut, err := codeStudioGitBounded(ctx, b, codeStudioGitSearchBytes, 60*time.Second, codeStudioGitSearchArgs(b, opts)...)
	if err != nil {
		return nil, false, err
	}
	if result.ExitCode > 1 {
		if strings.Contains(result.Output, "command line, ") || strings.Contains(result.Output, "-e option, ") {
			return nil, false, codeStudioGitError(http.StatusBadRequest, "search_pattern_invalid", "This search pattern is not valid.")
		}
		return nil, false, codeStudioGitFailure(result)
	}
	results, more := parseCodeStudioGitSearch(result.Output, opts.limit())
	for i := range results {
		results[i].Path = codeStudioGitVirtualPath(b, results[i].Path)
	}
	return results, more || cut, nil
}

// codeStudioGitSearchPath is the folder or file to search as a path of the workspace,
// without path the whole repository.
func codeStudioGitSearchPath(r *http.Request) (string, error) {
	raw := r.URL.Query().Get("path")
	repo, err := codeStudioGitRepoOf(r)
	if err != nil {
		return "", err
	}
	if repo == "" {
		return sanitizeCodeStudioPath(raw)
	}
	root := codeStudioWorkspaceRoot + "/" + repo
	if path, err := sanitizeCodeStudioPath(raw); raw == "" || err == nil && path == root {
		return root, nil
	}
	rel, err := codeStudioGitRequestPath(r, raw)
	return root + "/" + rel, err
}

// parseCodeStudioGitSearch reads "path NUL line NUL text LF" records. Older versions of
// Git separate line and text by a colon. A record that was cut off at the end is dropped.
func parseCodeStudioGitSearch(output string, limit int) ([]codeStudioSearchResult, bool) {
	results := []codeStudioSearchResult{}
	for output != "" {
		path, rest, ok := strings.Cut(output, "\x00")
		text, tail, ended := strings.Cut(rest, "\n")
		if !ok || !ended {
			break
		}
		output = tail
		end := strings.IndexAny(text, "\x00:")
		if end < 0 {
			continue
		}
		line, err := strconv.Atoi(text[:end])
		if err != nil || line <= 0 {
			continue
		}
		if len(results) == limit {
			return results, true
		}
		preview, _ := capCodeStudioExecOutput(strings.TrimSuffix(text[end+1:], "\r"), codeStudioGitSearchPreview)
		results = append(results, codeStudioSearchResult{Path: path, Line: line, Preview: preview})
	}
	return results, false
}
