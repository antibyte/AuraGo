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

// The same letter is a password for one program and something else for the next one.
func TestRedactCommandLineKnowsThePrograms(t *testing.T) {
	for command, want := range map[string]string{
		"redis-cli -a hunter2 ping":                               "redis-cli -a [redacted] ping",
		"redis-cli -h cache -p 6379 -a 'hunter2 x' INFO":          "redis-cli -h cache -p 6379 -a [redacted] INFO",
		"docker exec -it cache valkey-cli -a hunter2 info":        "docker exec -it cache valkey-cli -a [redacted] info",
		"redis-cli -h cache AUTH app hunter2":                     "redis-cli -h cache AUTH [redacted]",
		"docker login -u me -p hunter2 ghcr.io":                   "docker login -u me -p [redacted] ghcr.io",
		"docker login ghcr.io -u me -phunter2":                    "docker login ghcr.io -u me -p[redacted]",
		"sudo podman login -p=hunter2 quay.io":                    "sudo podman login -p=[redacted] quay.io",
		"helm registry login -u me -p hunter2 x.org":              "helm registry login -u me -p [redacted] x.org",
		"docker login -u me \\\n  -p hunter2 ghcr.io":             "docker login -u me \\\n  -p [redacted] ghcr.io",
		"mongosh -u root -p hunter2 --host db":                    "mongosh -u root -p [redacted] --host db",
		"mongodump -uroot -phunter2":                              "mongodump -uroot -p[redacted]",
		"docker exec db mongo -u root -p hunter2":                 "docker exec db mongo -u root -p [redacted]",
		"/usr/bin/mongosh -p hunter2":                             "/usr/bin/mongosh -p [redacted]",
		"ldapsearch -x -D cn=admin,dc=x -w hunter2 -b dc=x":       "ldapsearch -x -D cn=admin,dc=x -w [redacted] -b dc=x",
		"ldappasswd -D cn=a -w hunter2 -a hunter3 -s hunter4 u=b": "ldappasswd -D cn=a -w [redacted] -a [redacted] -s [redacted] u=b",
		"smbclient -U ann%hunter2 //nas/share":                    "smbclient -U ann%[redacted] //nas/share",
		"smbclient //nas/share -U 'HOME/ann%hunter2 x' -c ls":     "smbclient //nas/share -U 'HOME/ann%[redacted]' -c ls",
		"rpcclient --user=ann%hunter2 nas":                        "rpcclient --user=ann%[redacted] nas",
		"htpasswd -b .htpasswd ann hunter2":                       "htpasswd -b .htpasswd ann [redacted]",
		"htpasswd -bc auth/htpasswd ann hunter2 2>&1":             "htpasswd -bc auth/htpasswd ann [redacted] 2>&1",
		"htpasswd -c -bB -C 12 users ann 'hunter2 x' && ls":       "htpasswd -c -bB -C 12 users ann [redacted] && ls",
		"docker run --rm httpd htpasswd -Bbn ann hunter2 > users": "docker run --rm httpd htpasswd -Bbn ann [redacted] > users",
		"7z a -phunter2 -mhe=on a.7z docs":                        "7z a -p[redacted] -mhe=on a.7z docs",
		"7za x '-ooutput' -p\"hunter2 x\" a.7z":                   "7za x '-ooutput' -p[redacted] a.7z",
		"rar a -hphunter2 a.rar docs":                             "rar a -hp[redacted] a.rar docs",
		"zip -r -P hunter2 a.zip docs":                            "zip -r -P [redacted] a.zip docs",
		"sqlcmd -S db -U sa -P hunter2 -Q 'select 1'":             "sqlcmd -S db -U sa -P [redacted] -Q 'select 1'",
		"plink -pw hunter2 ann@nas":                               "plink -pw [redacted] ann@nas",
		"ssh-keygen -t ed25519 -N hunter2 -f key":                 "ssh-keygen -t ed25519 -N [redacted] -f key",
		"openssl rsa -in a.key -passin pass:hunter2 -out b.key":   "openssl rsa -in a.key -passin pass:[redacted] -out b.key",
		`bash -c "redis-cli -a hunter2 ping"`:                     `bash -c "redis-cli -a [redacted] ping"`,
		"ssh nas 'mongosh -p hunter2'":                            "ssh nas 'mongosh -p [redacted]'",
		"mysqlcheck -u root -phunter2 shop":                       "mysqlcheck -u root -p[redacted] shop",
	} {
		if got := RedactCommandLine(command); got != want {
			t.Errorf("%s\ngot  %s\nwant %s", command, got, want)
		}
	}
	for _, command := range []string{
		"ssh -p 2222 ann@nas uptime", "scp -P 2222 a ann@nas:b", "rsync -a -e 'ssh -p 2222' src/ nas:src/", "ssh-keygen -t ed25519 -N '' -f key",
		"docker run -d --name mongo -p 27017:27017 mongo:8", "docker run -p 127.0.0.1:6379:6379 redis", "docker run --name mongosh -p 8080-8090:80-90/tcp x",
		"docker login -u me ghcr.io", "docker login ghcr.io && docker run -p 8080 app", "docker login ghcr.io\ndocker run -p 8080 app",
		"docker compose -f mongo.yml -p shop up -d", "docker compose -p shop logs -f login", "podman ps -a",
		"redis-cli -h cache -p 6379 get a", "redis-cli --askpass ping", "redis-cli -h cache get auth", "mongosh --port 27017 shop", "mongosh -u root -p --host db",
		"ldapsearch -x -W -D cn=admin -s base", "ldapsearch -LLL -a always -s sub uid=ann", "smbclient -L //nas -U guest", "net use", "date +%s%N",
		"htpasswd -c users ann", "htpasswd -D users ann", "cat htpasswd -b", "7z x a.7z -ooutput -y", "7z a -p a.7z docs", "7z l a.7z | grep -p x",
		"unzip -p a.zip b.txt", "zip -r a.zip src", "tar -a -cf a.zip -p src", "mkdir -p a/b", "cp -a src dst", "ls -a", "ps -p 4711", "grep -w main a.go",
		"psql -U shop -p 5432 -w shop", "git commit -a -m 'login with -p'", "go test -p 4 ./...", "npm login", "az login", "cf push -p app.war", "oc get pods -w",
		"openssl req -new -key a.pem -out a.csr", "openssl s_client -connect x.org:443", "sshpass -e ssh -p 22 nas",
	} {
		if got := RedactCommandLine(command); got != command {
			t.Errorf("%s\nbecame %s", command, got)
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
