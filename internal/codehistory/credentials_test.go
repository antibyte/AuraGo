package codehistory

import (
	"path"
	"slices"
	"strings"
	"testing"
)

// testKey is a made-up key, joined at run time so that secret scanners do not report it.
func testKey(label, body string) string {
	return "-----BEGIN " + label + "-----\n" + body + "\n-----END " + label + "-----\n"
}

const testKeyLine = "b3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQAAAAAAAAABAAAAMwAAAAtzc2gt"

func TestHoldsCredentials(t *testing.T) {
	key := testKey("OPENSSH PRIVATE KEY", testKeyLine)
	for name, file := range map[string][2]string{
		"by its name":           {"app/.env", "A=1"},
		"key":                   {"notes.txt", "see below\n" + key},
		"key in JSON":           {"service.json", `{"private_key": "` + strings.ReplaceAll(key, "\n", `\n`) + `"}`},
		"key in source code":    {"fixture.go", "const key = `" + key + "`"},
		"key in one line":       {"a.yaml", "key: " + strings.ReplaceAll(key, "\n", " ")},
		"encrypted key":         {"a.txt", testKey("RSA PRIVATE KEY", "Proc-Type: 4,ENCRYPTED\nDEK-Info: AES-256-CBC,0011\n\n"+testKeyLine)},
		"PGP":                   {"a.txt", testKey("PGP PRIVATE KEY BLOCK", "Version: GnuPG v2\n\n"+testKeyLine)},
		"key after its check":   {"a.go", "if strings.Contains(s, `-----BEGIN PRIVATE KEY-----`) {}\n" + key},
		"key as a list":         {"a.js", `const key = ["-----BEGIN PRIVATE KEY-----",` + "\n  '" + testKeyLine + "',\n]"},
		"key after a word":      {"a.tmpl", "-----BEGIN PRIVATE KEY-----\n(our key)\n  " + testKeyLine + "\n"},
		"encrypted key in JSON": {"a.json", `{"key": "-----BEGIN RSA PRIVATE KEY-----\nProc-Type: 4,ENCRYPTED\nDEK-Info: AES-256-CBC,0011\n\n` + testKeyLine + `\n"}`},
		"key without its end":   {"a.txt", strings.Split(key, "\n-----END")[0]},
		"login of Composer":     {"shop/auth.json", `{"http-basic": {"repo.example.org": {"username": "a", "password": "b"}}}`},
	} {
		if !HoldsCredentials(file[0], []byte(file[1])) {
			t.Errorf("%s: %s can be read", name, file[0])
		}
	}
	// HasPrivateKey says yes to all with a header. Then the agent could not work on the
	// code that handles keys, although no key is in it.
	for name, file := range map[string][2]string{
		"empty":                {".env", " \n"},
		"check for a key":      {"scan.go", "var headers = []string{\"-----BEGIN PRIVATE KEY-----\",\n\t\"-----BEGIN RSA PRIVATE KEY-----\"}\nfunc scanEveryFileOfThisFolderForPrivateKeys2() {}"},
		"placeholder":          {"form.html", `<textarea placeholder="-----BEGIN OPENSSH PRIVATE KEY-----"></textarea><script src="/static/vendor/a/very/long/path/to/some/file"></script>`},
		"made-up key":          {"ssh_test.go", testKey("OPENSSH PRIVATE KEY", "not-a-real-key")},
		"certificate":          {"ca.txt", testKey("CERTIFICATE", testKeyLine)},
		"translations":         {"locales/en/auth.json", `{"bearer": "Bearer token", "title": "Sign in"}`},
		"empty Composer login": {"shop/auth.json", `{"http-basic": {}, "github-oauth": {}}`},
	} {
		if HoldsCredentials(file[0], []byte(file[1])) {
			t.Errorf("%s: %s cannot be read", name, file[0])
		}
	}
}

func TestVariableNames(t *testing.T) {
	for name, test := range map[string]struct {
		file, content string
		want          []string
	}{
		"env":       {"app/.env", "\ufeff# comment\nDB_HOST=db\nexport DB_PASSWORD='hunter2'\r\n\nEMPTY=\nDB_HOST=again\nlower.case = x # note\n", []string{"DB_HOST", "DB_PASSWORD", "EMPTY", "lower.case"}},
		"more env":  {"prod.env", "A=1", []string{"A"}},
		"quotes":    {".env", "KEY=\"-----BEGIN\nabc=\nHUNTER2=\n-----END\"\nNEXT=\"a \\\" b\"\nMSG=it's\nLAST=1", []string{"KEY", "NEXT", "MSG", "LAST"}},
		"terraform": {"infra/prod.tfvars", "db_password = \"hunter2\"\nregion = \"eu\"\n", []string{"db_password", "region"}},
		"npm":       {".npmrc", "engine-strict=true\n//registry.npmjs.org/:_authToken=hunter2\n@me:registry=https://x.org\n", []string{"engine-strict", "//registry.npmjs.org/:_authToken", "@me:registry"}},
		"WireGuard": {"wg0.conf", "[Interface]\nPrivateKey = " + testWireGuardKey + "\nListenPort = 51820\n\n[Peer]\nPublicKey = " + testWireGuardKey + "\n", []string{"PrivateKey", "ListenPort", "PublicKey"}},
		"Boto":      {".boto", "[Credentials]\ngs_access_key_id = hunter2\n", []string{"gs_access_key_id"}},
		"sections":  {".aws/credentials", "[default]\naws_access_key_id = hunter2\naws_secret_access_key = hunter3\n", []string{"aws_access_key_id", "aws_secret_access_key"}},
		// Nothing of a value may look like a name.
		"broken value":     {".env", "KEY=abc\nHunter2hunter2+x=\nB=1", nil},
		"value on its own": {".env", "KEY=\nhunter2", nil},
		"open quote":       {".env", "KEY='abc\nHUNTER2=\n", nil},
		"cut value":        {".env", "KEY=abc\nHunter2xyz=\n", []string{"KEY"}},
		"only a password":  {".vault_pass", "hunter2=", nil},
		"password in text": {"secret.txt", "HUNTER2=\n", nil},
		"JSON":             {"credentials.json", `{"a": "b=c"}`, nil},
		"block":            {"a.tfvars", "tags = {\n  a = \"b\"\n}\n", nil},
	} {
		if got := VariableNames("/workspace/"+test.file, []byte(test.content)); !slices.Equal(got, test.want) {
			t.Errorf("%s: %q, want %q", name, got, test.want)
		}
	}
}

// Whatever IsSensitivePath knows, a search by name has to find.
func TestSensitiveNamesCoverTheList(t *testing.T) {
	folders, files, paths := SensitiveNames()
	for _, sample := range sensitiveSamples {
		clean := path.Clean("/" + strings.ToLower(strings.ReplaceAll(sample, `\`, "/")))
		if strings.Contains(clean+"/", "/.git/") || path.Base(clean) == ".docker" { // left out on purpose, and a mixed folder
			continue
		}
		covered := slices.ContainsFunc(files, func(pattern string) bool { ok, _ := path.Match(pattern, path.Base(clean)); return ok })
		for _, segment := range strings.Split(clean, "/") {
			covered = covered || slices.Contains(folders, segment)
		}
		for _, pattern := range paths {
			covered = covered || strings.Contains(clean, strings.Trim(pattern, "*"))
		}
		if !covered {
			t.Errorf("a search does not find %s", sample)
		}
	}
}
