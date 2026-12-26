// Package codehistory owns the local history of Code Studio: file versions, agent
// checkpoints and the rule which files never leave the workspace.
package codehistory

import (
	"path"
	"regexp"
	"slices"
	"strings"
)

// sensitiveDirs hold credentials or repository internals; nothing below them counts
// as an ordinary file.
var sensitiveDirs = map[string]bool{
	".ssh": true, ".aws": true, ".gnupg": true, ".kube": true, ".docker": true, ".git": true,
}

// projectFiles are the exceptions: projects keep Dockerfiles in .docker and the task
// definitions of a deployment in .aws. No login lies in a file with such a name.
var projectFiles = map[string]*regexp.Regexp{
	".docker": regexp.MustCompile(`^(?:dockerfile(?:\..+)?|(?:docker-)?compose.*\.ya?ml|.+\.(?:dockerfile|conf|cnf|ini|sh|md|php|sql))$`),
	".aws":    regexp.MustCompile(`^task-?def(?:inition)?.*\.json$`),
}

var sensitiveNames = map[string]bool{
	".npmrc": true, ".pypirc": true, ".netrc": true, "_netrc": true, ".pgpass": true, ".git-credentials": true, ".dockercfg": true,
	"htpasswd": true, "wp-config.php": true, ".vault-token": true, ".my.cnf": true, ".s3cfg": true, ".boto": true,
	"rclone.conf": true, "oauth_creds.json": true, "settings-security.xml": true,
}

// sensitiveLogins are files with an ordinary name in the folder where a tool keeps its
// login. auth.json is also a name for translations and test data, so it counts only there
// and next to the workspace itself, where Composer reads it. age and SOPS call their keys
// keys.txt. The names of WireGuard are those of its network interfaces: wg0.conf.
var sensitiveLogins = regexp.MustCompile(`/(?:gh/hosts\.yml|glab-cli/config\.yml|\.m2/settings\.xml|\.gradle/gradle\.properties|` +
	`(?:\.composer|\.config/composer|\.config/containers|\.codex|opencode)/auth\.json|\.?(?:age|sops)/keys\.txt|wg[^/]*\.conf)$|^(?:/workspace)?/auth\.json$`)

// envTemplates are the .env files that exist to be shared.
var envTemplates = map[string]bool{
	".env.example": true, ".env.sample": true, ".env.template": true, ".env.dist": true, "example.env": true, "sample.env": true,
}

// backupSuffixes are what editors and people append to a name. The content stays the same.
var backupSuffixes = []string{"~", ".bak", ".backup", ".old", ".orig", ".save"}

var sshKeyPrefixes = []string{"id_rsa", "id_dsa", "id_ecdsa", "id_ed25519"}

// Terraform keeps secrets in plain text, in its state and in the values of its variables.
var sensitiveSuffixes = []string{
	".pem", ".key", ".p12", ".pfx", ".jks", ".keystore", ".kdbx", ".ppk", ".gpg", ".asc",
	".tfstate", ".tfvars", ".tfvars.json", ".htpasswd", ".kubeconfig", ".ovpn",
}

var secretWords = []string{"secret", "credential", "kubeconfig", "vault_pass", "vault-pass"}

// secretDataExtensions are the files in which a name with one of the secretWords means
// content. Source files such as secret_store.go stay usable.
var secretDataExtensions = map[string]bool{
	"": true, ".json": true, ".yaml": true, ".yml": true, ".toml": true, ".ini": true,
	".conf": true, ".txt": true, ".env": true, ".properties": true,
}

// IsSensitivePath reports whether the file at vpath is likely to hold credentials.
// Local history does not store it, AI requests do not contain it, and checkpoints do
// not show its content. Case does not matter; a listed folder itself counts too.
func IsSensitivePath(vpath string) bool {
	clean := path.Clean("/" + strings.ToLower(strings.ReplaceAll(vpath, `\`, "/")))
	name := path.Base(clean)
	for _, segment := range strings.Split(clean, "/") {
		if sensitiveDirs[segment] && (projectFiles[segment] == nil || !projectFiles[segment].MatchString(name)) {
			return true
		}
	}
	for _, suffix := range backupSuffixes {
		clean, name = strings.TrimSuffix(clean, suffix), strings.TrimSuffix(name, suffix)
	}
	if sensitiveNames[name] || sensitiveLogins.MatchString(clean) {
		return true
	}
	// prod.env is as common a name as .env.prod.
	if strings.HasPrefix(name, ".env") || strings.HasSuffix(name, ".env") {
		return !envTemplates[name]
	}
	for _, prefix := range sshKeyPrefixes {
		if strings.HasPrefix(name, prefix) {
			return true
		}
	}
	for _, suffix := range sensitiveSuffixes {
		if strings.HasSuffix(name, suffix) {
			return true
		}
	}
	// ".credentials" is a hidden file without an extension, not an extension.
	return secretDataExtensions[path.Ext(strings.TrimLeft(name, "."))] &&
		slices.ContainsFunc(secretWords, func(word string) bool { return strings.Contains(name, word) })
}

var privateKeyHeader = regexp.MustCompile(`-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----`)

// otherPrivateKey finds the keys of age, PuTTY and WireGuard. They have no such header, so a
// part of the key itself has to be there: source code that only looks for them is no secret.
var otherPrivateKey = regexp.MustCompile(`AGE-SECRET-KEY-(?:PQ-)?1[02-9AC-HJ-NP-Z]{32}` +
	`|Private-Lines: *[0-9]+(?:\s|\\[nr])+[A-Za-z0-9+/]{28}` +
	`|(?m:^[ \t#;]*(?i:PrivateKey|PresharedKey)[ \t]*=[ \t]*[A-Za-z0-9+/]{43}=[ \t\r]*(?:[#;].*)?$)`)

// HasPrivateKey reports whether text contains the header of a PEM or PGP private key, or a
// private key of age, PuTTY or WireGuard.
func HasPrivateKey(text string) bool {
	return privateKeyHeader.MatchString(text) || otherPrivateKey.MatchString(text)
}
