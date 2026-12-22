package codehistory

import "testing"

func TestIsSensitivePath(t *testing.T) {
	sensitive := []string{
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
	}
	for _, path := range sensitive {
		if !IsSensitivePath(path) {
			t.Errorf("%s must be sensitive", path)
		}
	}
	ordinary := []string{
		"", "/workspace", "/workspace/main.go",
		"/workspace/.env.example", "/workspace/.env.sample", "/workspace/web/.env.template",
		"/workspace/.gitignore", "/workspace/.gitattributes", "/workspace/.github/workflows/ci.yml",
		"/workspace/.dockerignore", "/workspace/docker/config.json", "/workspace/git/config",
		"/workspace/secret_store.go", "/workspace/credential-form.tsx", "/workspace/test_secrets.py", "/workspace/secrets.md",
		"/workspace/secrets/main.go", "/workspace/keys.json", "/workspace/key", "/workspace/environment.ts", "/workspace/env", "/workspace/config.environment",
		"/workspace/my_id_rsa_notes.md", "/workspace/tfstate.go",
	}
	for _, path := range ordinary {
		if IsSensitivePath(path) {
			t.Errorf("%s must stay usable", path)
		}
	}
}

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
	for _, text := range []string{"", "PRIVATE KEY", header("PUBLIC KEY"), header("CERTIFICATE"), "-----BEGIN a PRIVATE KEY-----", "-----END PRIVATE KEY-----"} {
		if HasPrivateKey(text) {
			t.Errorf("%q is not a private key", text)
		}
	}
}
