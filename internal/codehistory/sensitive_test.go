package codehistory

import (
	"regexp"
	"strings"
	"testing"
)

// sensitiveSamples and ordinarySamples also check the patterns for a search.
var (
	sensitiveSamples = []string{
		"/workspace/.env", "/workspace/app/.env.local", "/workspace/.envrc", "/workspace/.ENV",
		"/workspace/prod.env", "/workspace/deploy/Staging.ENV",
		"/workspace/.npmrc", "/workspace/.pypirc", "/workspace/.netrc", "/workspace/.pgpass",
		"/workspace/.git-credentials", "/workspace/.dockercfg",
		"/workspace/.ssh/config", "/workspace/home/.aws/config", "/workspace/.gnupg/pubring.kbx",
		"/workspace/.kube/config", "/workspace/.docker/config.json", "/workspace/.git/config",
		"/workspace/.git/hooks/pre-commit", "/workspace/.ssh", `\workspace\.ssh\known_hosts`,
		"/workspace/id_rsa", "/workspace/id_rsa.pub", "/workspace/id_dsa", "/workspace/id_ecdsa_sk", "/workspace/id_ed25519",
		"/workspace/tls/server.pem", "/workspace/tls/server.key", "/workspace/a.p12", "/workspace/a.PFX",
		"/workspace/a.jks", "/workspace/a.keystore", "/workspace/a.kdbx", "/workspace/a.ppk", "/workspace/a.gpg", "/workspace/a.asc",
		"/workspace/terraform.tfstate", "/workspace/terraform.tfstate.backup",
		"/workspace/client_secret.json", "/workspace/Secrets.yaml", "/workspace/app-secret.yml", "/workspace/secrets.toml",
		"/workspace/secret.ini", "/workspace/secret.conf", "/workspace/secret.txt", "/workspace/secret.env",
		"/workspace/secret.properties", "/workspace/credentials", "/workspace/.credentials", "/workspace/.secrets.json",
		"credentials.json",
		"/workspace/infra/prod.tfvars", "/workspace/terraform.tfvars.json", "/workspace/web/.htpasswd", "/workspace/registry/htpasswd", "/workspace/site.htpasswd",
		"/workspace/kubeconfig", "/workspace/kubeconfig.yaml", "/workspace/prod-kubeconfig", "/workspace/staging.kubeconfig",
		"/workspace/blog/wp-config.php", "/workspace/blog/wp-config.php.bak", "/workspace/blog/wp-config.php~",
		"/workspace/.vault_pass", "/workspace/ansible/.vault_pass.txt", "/workspace/vault-password", "/workspace/.vault-token",
		"/workspace/.config/gh/hosts.yml", "/workspace/gh/hosts.yml", "/workspace/.config/glab-cli/config.yml",
		"/workspace/.m2/settings.xml", "/workspace/.m2/settings-security.xml", "/workspace/.gradle/gradle.properties",
		"/workspace/auth.json", "auth.json", "/workspace/.composer/auth.json", "/workspace/home/.config/composer/auth.json",
		"/workspace/.codex/auth.json", "/workspace/.config/containers/auth.json", "/workspace/.local/share/opencode/auth.json",
		"/workspace/.gemini/oauth_creds.json", "/workspace/.my.cnf", "/workspace/.s3cfg", "/workspace/.config/rclone/rclone.conf",
		"/workspace/.env.local.bak", "/workspace/tls/server.key.old", "/workspace/credentials.json.orig",
		"/workspace/.docker", "/workspace/.docker/contexts/tls/a/ca.crt", "/workspace/.aws/sso/cache/1f.json", "/workspace/.aws/credentials",
		"/workspace/_netrc", "/workspace/home/_NETRC", "/workspace/.boto", "/workspace/office.ovpn", "/workspace/vpn/client.ovpn.bak",
		"/workspace/wg0.conf", "/workspace/etc/wireguard/wg-home.conf", "/workspace/wg.conf", "/workspace/wg0.conf.old", "/workspace/a.PPK",
		"/workspace/.config/sops/age/keys.txt", "/workspace/.config/age/keys.txt", "/workspace/.age/keys.txt", "/workspace/sops/keys.txt~",
	}
	ordinarySamples = []string{
		"", "/workspace", "/workspace/main.go",
		"/workspace/.env.example", "/workspace/.env.sample", "/workspace/web/.env.template",
		"/workspace/.gitignore", "/workspace/.gitattributes", "/workspace/.github/workflows/ci.yml",
		"/workspace/.dockerignore", "/workspace/docker/config.json", "/workspace/git/config",
		"/workspace/secret_store.go", "/workspace/credential-form.tsx", "/workspace/test_secrets.py", "/workspace/secrets.md",
		"/workspace/secrets/main.go", "/workspace/keys.json", "/workspace/key", "/workspace/environment.ts", "/workspace/env", "/workspace/config.environment",
		"/workspace/my_id_rsa_notes.md", "/workspace/tfstate.go",
		"/workspace/infra/prod.tfvars.example", "/workspace/infra/variables.tf", "/workspace/tfvars.go", "/workspace/htpasswd.py",
		"/workspace/kubeconfig.go", "/workspace/docs/kubeconfig.md", "/workspace/create_kubeconfig.sh", "/workspace/blog/wp-config-sample.php",
		"/workspace/vault_pass.py", "/workspace/ansible/vault.yml", "/workspace/src/hosts.yml", "/workspace/inventory/hosts.yml", "/workspace/config.yml",
		"/workspace/settings.xml", "/workspace/gradle.properties", "/workspace/gradle/wrapper/gradle-wrapper.properties",
		"/workspace/testdata/auth.json", "/workspace/locales/en/auth.json", "/workspace/src/containers/auth.json", "/workspace/auth.ts",
		"/workspace/.docker/php/Dockerfile", "/workspace/.docker/nginx/default.conf", "/workspace/.docker/entrypoint.sh", "/workspace/.docker/docker-compose.yml",
		"/workspace/.aws/task-definition.json", "/workspace/.env.dist", "/workspace/.env.example.bak", "/workspace/main.go.orig", "/workspace/~",
		"/workspace/netrc.go", "/workspace/my_netrc", "/workspace/boto.py", "/workspace/boto/config.py", "/workspace/ovpn.go", "/workspace/docs/ovpn.md",
		"/workspace/wg0.conf.example", "/workspace/wg.go", "/workspace/wg/nginx.conf", "/workspace/awg.conf", "/workspace/shaders/wgsl.conf.js",
		"/workspace/keys.txt", "/workspace/i18n/keys.txt", "/workspace/storage/keys.txt", "/workspace/age/ages.txt", "/workspace/age/keys.txt.go",
	}
)

func TestIsSensitivePath(t *testing.T) {
	for _, path := range sensitiveSamples {
		if !IsSensitivePath(path) {
			t.Errorf("%s must be sensitive", path)
		}
	}
	for _, path := range ordinarySamples {
		if IsSensitivePath(path) {
			t.Errorf("%s must stay usable", path)
		}
	}
}

// Made up at run time, so that secret scanners do not report this file.
var (
	testAgeKey       = "AGE-SECRET-KEY-" + "1" + strings.Repeat("QPZRY9X8GF2TVDW0S3JN54KHCE6MUA7L", 2)[:58]
	testPuTTYKey     = "PuTTY-User-Key-File-3: ssh-ed25519\r\nEncryption: none\r\nComment: a\r\nPublic-Lines: 1\r\nAAAA\r\nPrivate-Lines: 1\r\n" + strings.Repeat("aB3/", 12) + "\r\nPrivate-MAC: " + strings.Repeat("0a", 32) + "\r\n"
	testWireGuardKey = strings.Repeat("aB3/", 10) + "aB8="
)

func TestHasPrivateKey(t *testing.T) {
	// Joined at run time so that secret scanners do not report this file.
	header := func(label string) string { return "-----BEGIN " + label + "-----" }
	for _, label := range []string{
		"PRIVATE KEY", "RSA PRIVATE KEY", "EC PRIVATE KEY", "DSA PRIVATE KEY", "OPENSSH PRIVATE KEY",
		"ENCRYPTED PRIVATE KEY", "PGP PRIVATE KEY BLOCK",
	} {
		if !HasPrivateKey("key = `" + header(label) + "\nMIIE\n`") {
			t.Errorf("%s was not recognised", label)
		}
	}
	for name, text := range map[string]string{
		"age": "# public key: age1abc\n" + testAgeKey + "\n", "age in code": `key := "` + testAgeKey + `"`, "age, hybrid": strings.Replace(testAgeKey, "KEY-1", "KEY-PQ-1", 1),
		"PuTTY": testPuTTYKey, "PuTTY in JSON": strings.ReplaceAll(testPuTTYKey, "\r\n", `\r\n`),
		"WireGuard": "[Interface]\nAddress = 10.0.0.2/32\nPrivateKey = " + testWireGuardKey + "\n", "WireGuard, Windows": "privatekey=" + testWireGuardKey + "\r\n[Peer]\r\n",
		"WireGuard, shared": "[Peer]\n  PresharedKey = " + testWireGuardKey + " # of the office", "WireGuard, switched off": "#PrivateKey = " + testWireGuardKey,
	} {
		if !HasPrivateKey(text) || !HoldsCredentials("notes.md", []byte(text)) || !ShowsPrivateKey(text) {
			t.Errorf("%s was not recognised", name)
		}
		if found, err := regexp.MatchString("(?m)"+PrivateKeyPattern, text); err != nil || !found {
			t.Errorf("a search does not find %s: %v", name, err)
		}
	}
	// The end of a PuTTY key says what stands before it.
	if _, end, _ := strings.Cut(testPuTTYKey, "Private-Lines: 1\r\n"); !ShowsPrivateKey(end) {
		t.Error("the end of a PuTTY key was not recognised")
	}
	for _, text := range []string{
		`if strings.HasPrefix(line, "AGE-SECRET-KEY-1") {`, "AGE-SECRET-KEY-1...", `const agePattern = /AGE-SECRET-KEY-1[A-Z0-9]{58}/`,
		`strings.Contains(text, "PuTTY-User-Key-File-") && strings.Contains(text, "Private-Lines: ")`, "Private-Lines: 14\n<base64>",
		"PrivateKey = <your key>", "PrivateKey = ", "PublicKey = " + testWireGuardKey, `PrivateKey: "` + testWireGuardKey + `",`,
		"PrivateKey = load(" + testWireGuardKey + ")", "privateKey = crypto.createPrivateKey(options)",
	} {
		if HasPrivateKey(text) || HoldsCredentials("a.go", []byte(text)) {
			t.Errorf("%q is not a private key", text)
		}
	}
	for _, text := range []string{"", "PRIVATE KEY", header("PUBLIC KEY"), header("CERTIFICATE"), "-----BEGIN a PRIVATE KEY-----", "-----END PRIVATE KEY-----"} {
		if HasPrivateKey(text) {
			t.Errorf("%q is not a private key", text)
		}
	}
}
