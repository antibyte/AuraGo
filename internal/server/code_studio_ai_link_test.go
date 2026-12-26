package server

import (
	"strings"
	"testing"
)

func TestCodeStudioCompareURL(t *testing.T) {
	const github, gitlab, gitea, unknown = codeStudioHostGitHub, codeStudioHostGitLab, codeStudioHostGitea, codeStudioHostUnknown
	tests := []struct {
		remote, provider, base, head, link, kind string
	}{
		{"https://github.com/owner/repo.git", "", "main", "fix", "https://github.com/owner/repo/compare/main...fix?expand=1", github},
		{"git@github.com:owner/repo.git", "", "main", "feature/a#1 b", "https://github.com/owner/repo/compare/main...feature/a%231%20b?expand=1", github},
		{"ssh://git@github.example.org:2222/owner/repo", "", "main", "fix", "https://github.example.org/owner/repo/compare/main...fix?expand=1", github},
		{"github.com:owner/repo.git\n", "", "main", "fix", "https://github.com/owner/repo/compare/main...fix?expand=1", github},
		{"https://GitHub.com./owner/repo/", "", "main", "fix", "https://github.com/owner/repo/compare/main...fix?expand=1", github},
		{"https://gitlab.com/group/sub/repo.git", "", "main", "feature/a&b", "https://gitlab.com/group/sub/repo/-/merge_requests/new?merge_request[source_branch]=feature%2Fa%26b&merge_request[target_branch]=main", gitlab},
		{"https://codeberg.org/owner/repo.git", "", "main", "fix", "https://codeberg.org/owner/repo/compare/main...fix", gitea},
		{"http://gitea.lan:3000/owner/repo.git", "", "main", "fix", "http://gitea.lan:3000/owner/repo/compare/main...fix", gitea},
		{"git@my-forgejo.lan:owner/repo.git", "", "main", "fix", "https://my-forgejo.lan/owner/repo/compare/main...fix", gitea},
		// The user's choice counts only for a host nobody can recognise.
		{"https://git.example.org/owner/repo.git", "", "main", "fix", "", unknown},
		{"https://git.example.org/owner/repo.git", "nonsense", "main", "fix", "", unknown},
		{"https://git.example.org/owner/repo.git", gitea, "main", "fix", "https://git.example.org/owner/repo/compare/main...fix", gitea},
		{"http://192.168.1.5:3000/owner/repo.git", gitea, "main", "fix", "http://192.168.1.5:3000/owner/repo/compare/main...fix", gitea},
		{"http://[fd00::5]:3000/owner/repo.git", gitea, "main", "fix", "http://[fd00::5]:3000/owner/repo/compare/main...fix", gitea},
		{"https://github.com/owner/repo", gitlab, "main", "fix", "https://github.com/owner/repo/compare/main...fix?expand=1", github},
		// No web page.
		{"https://github.com/owner/repo", "", "", "fix", "", github},
		{"https://github.com/repo.git", "", "main", "fix", "", ""},
		{"https://github.com/owner/../repo", "", "main", "fix", "", ""},
		{"https://github.com/own%65r/repo", "", "main", "fix", "", ""},
		{"file:///srv/git/github/repo.git", "", "main", "fix", "", ""},
		{"git://github.com/owner/repo.git", "", "main", "fix", "", ""},
		{"ext::sh -c id", "", "main", "fix", "", ""},
		{"/srv/git/owner/repo.git", github, "main", "fix", "", ""},
		{"../owner/repo.git", github, "main", "fix", "", ""},
		{`C:\git\owner\repo.git`, github, "main", "fix", "", ""},
		{"C:/git/owner/repo.git", github, "main", "fix", "", ""},
		{"", github, "main", "fix", "", ""},
	}
	for _, test := range tests {
		link, kind := codeStudioCompareURL(test.remote, test.provider, test.base, test.head)
		if link != test.link || kind != test.kind {
			t.Errorf("%q, %q:\ngot  %q %q\nwant %q %q", test.remote, test.provider, link, kind, test.link, test.kind)
		}
	}
}

// Whatever form the address has, neither a password nor a token gets into the link.
func TestCodeStudioCompareURLNeverShowsCredentials(t *testing.T) {
	// Joined at run time so that secret scanners do not report this file.
	token := "ghp" + "_" + strings.Repeat("a1B2", 9)
	for _, remote := range []string{
		"https://user:hunter2@github.com/owner/repo.git",
		"https://" + token + "@github.com/owner/repo.git",
		"https://x-access-token:" + token + "@github.com/owner/repo.git",
		"https://oauth2:hunter2@gitlab.com/owner/repo.git",
		"https://user:hunter2%40x@gitlab.com/owner/repo.git",
		"https://user:hunter2/x@github.com/owner/repo.git",
		"https://user:p@hunter2@github.com/owner/repo.git",
		"https://user:12/hunter2@github.com/owner/repo.git",
		"https://github.com/owner/repo.git?access_token=hunter2",
		"https://github.com/owner/repo.git#hunter2",
		"https://github.com/owner/repo;token=hunter2",
		"https://github.example.org/" + token + "/owner/repo.git",
		"https://git.example.org/" + strings.Repeat("0123456789", 4) + "/owner/repo.git",
		"https://" + token + "/owner/repo.git",
		"ssh://user:hunter2@github.com:22/owner/repo.git",
		"user:hunter2@github.com:owner/repo.git",
		"hunter2@github.com:owner/repo.git",
		"git@github.com:hunter2@owner/repo.git",
	} {
		for _, provider := range []string{"", codeStudioHostGitHub, codeStudioHostGitLab, codeStudioHostGitea} {
			link, kind := codeStudioCompareURL(remote, provider, "main", "fix")
			if text := strings.ToLower(link + kind); strings.Contains(text, "hunter2") || strings.Contains(text, strings.ToLower(token)) ||
				strings.Contains(text, "0123456789") || strings.Contains(text, "@") || strings.Contains(text, "token") {
				t.Errorf("%q, %q: the link shows a credential: %q", remote, provider, link)
			}
		}
	}
	if link, _ := codeStudioCompareURL("https://user:hunter2@github.com/owner/repo.git", "", "main", "fix"); link != "https://github.com/owner/repo/compare/main...fix?expand=1" {
		t.Errorf("a password must not cost the link: %q", link)
	}
}
