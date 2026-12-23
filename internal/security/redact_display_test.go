package security

import (
	"strings"
	"testing"
)

func TestRedactCommandLine(t *testing.T) {
	release := RegisterScopedSensitiveExact("correct horse battery")
	defer release()
	for command, want := range map[string]string{
		"go test ./... -run TestToken -count=1":                     "go test ./... -run TestToken -count=1",
		"grep -rn password src | head":                              "grep -rn password src | head",
		"docker run -u 1000:1000 -p 80:80 image":                    "docker run -u 1000:1000 -p 80:80 image",
		"git clone ssh://git@example.org/x.git":                     "git clone ssh://git@example.org/x.git",
		"cat docs/token.md && ls --author x":                        "cat docs/token.md && ls --author x",
		"echo hello | wc -c":                                        "echo hello | wc -c",
		"tool --password hunter2 --verbose":                         "tool --password [redacted] --verbose",
		`tool --api-key="hunter2 x" run`:                            "tool --api-key=[redacted] run",
		"tool -token 'hunter2":                                      "tool -token [redacted]",
		"PGPASSWORD=hunter2 psql -h db":                             "PGPASSWORD=[redacted] psql -h db",
		"export GITHUB_TOKEN=hunter2; make":                         "export GITHUB_TOKEN=[redacted]; make",
		"MYSQL_PWD=hunter2 mysql":                                   "MYSQL_PWD=[redacted] mysql",
		`curl -H "Authorization: Basic hunter2==" https://x.org`:    `curl -H "Authorization: [redacted]" https://x.org`,
		"curl -H 'X-Api-Key: hunter2' https://x.org":                "curl -H 'X-Api-Key: [redacted]' https://x.org",
		"curl -u admin:hunter2 https://x.org":                       "curl -u admin:[redacted] https://x.org",
		"curl --user=admin:hunter2 https://x.org":                   "curl --user=admin:[redacted] https://x.org",
		"curl 'https://x.org/a?apikey=hunter2&page=2'":              "curl 'https://x.org/a?apikey=[redacted]&page=2'",
		"git push https://user:hunter2@x.org/a.git":                 "git push https://[redacted]@x.org/a.git",
		"git push https://hunter2hunter2hunter2@x.org/a.git":        "git push https://[redacted]@x.org/a.git",
		"echo hunter2 | sudo -S apt update":                         "echo [redacted] | sudo -S apt update",
		"printf '%s' hunter2 | docker login -u me --password-stdin": "printf [redacted] | docker login -u me --password-stdin",
		"sudo -S ls <<< hunter2":                                    "sudo -S ls <<< [redacted]",
		"sshpass -p hunter2 ssh a@b":                                "sshpass -p [redacted] ssh a@b",
		"mysql -u root -phunter2 db":                                "mysql -u root -p[redacted] db",
		"login correct horse battery":                               "login [redacted]",
	} {
		if got := RedactCommandLine(command); got != want {
			t.Errorf("%s\ngot  %s\nwant %s", command, got, want)
		}
	}
}

func TestRedactForDisplay(t *testing.T) {
	for _, token := range []string{"sk-proj-" + strings.Repeat("a1", 12), "ghp_" + strings.Repeat("a1", 12), "glpat-" + strings.Repeat("a1", 12),
		"AKIA" + strings.Repeat("A1", 8), "xoxb-" + strings.Repeat("12", 8), "eyJhbGciOiJI.eyJzdWIiOiIx.c2ln", "github_pat_" + strings.Repeat("a1", 12)} {
		if got := RedactForDisplay("use " + token + " here"); got != "use [redacted] here" {
			t.Errorf("%s: %q", token, got)
		}
	}
	for _, text := range []string{"func token(name string) string {", "risk-assessment-for-everyone-today", "\tif key == nil {", "why does the task-runner-with-long-name fail?"} {
		if got := RedactForDisplay(text); got != text {
			t.Errorf("%q became %q", text, got)
		}
	}
}
