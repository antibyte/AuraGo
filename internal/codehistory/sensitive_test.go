package codehistory

import "testing"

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
