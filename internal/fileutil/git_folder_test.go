package fileutil

import "testing"

func TestInGitFolder(t *testing.T) {
	for _, path := range []string{".git", ".git/config", "project/.git", "a/.git/hooks/pre-commit", `project\.git\config`, ".GIT/config", ".Git", ".git.", ".git ", ".git. . /config",
		"git~1", "GIT~1/config", "git~2", "git~1 ", ".git:stream", ".git::$INDEX_ALLOCATION/config", "GIT~1:$I30", ".g\u200cit", "\ufeff.git/config", ".gi\u206ft", "/abs/.git/HEAD"} {
		if !InGitFolder(path) {
			t.Errorf("%q is not found", path)
		}
	}
	for _, path := range []string{"", ".", "/", ".gitignore", ".gitattributes", ".gitmodules", ".github/workflows/a.yml", "git", "git/config", "a.git", "project.git/config", "git~", "git~a", "git~1a",
		"my.git", "..git", ".git-credentials", ".gitlab-ci.yml", ".git2/a", "digit~1", " .git"} {
		if InGitFolder(path) {
			t.Errorf("%q is taken for .git", path)
		}
	}
}
