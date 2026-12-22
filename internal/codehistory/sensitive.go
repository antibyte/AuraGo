// Package codehistory owns the local history of Code Studio: file versions, agent
// checkpoints and the rule which files never leave the workspace.
package codehistory

import (
	"path"
	"regexp"
	"strings"
)

// sensitiveDirs hold credentials or repository internals; nothing below them counts
// as an ordinary file.
var sensitiveDirs = map[string]bool{
	".ssh": true, ".aws": true, ".gnupg": true, ".kube": true, ".docker": true, ".git": true,
}

var sensitiveNames = map[string]bool{
	".npmrc": true, ".pypirc": true, ".netrc": true, ".pgpass": true, ".git-credentials": true, ".dockercfg": true,
}

// envTemplates are the .env files that exist to be shared.
var envTemplates = map[string]bool{".env.example": true, ".env.sample": true, ".env.template": true}

var sshKeyPrefixes = []string{"id_rsa", "id_dsa", "id_ecdsa", "id_ed25519"}

// Terraform state holds secrets in plain text, and its backup is the previous state.
var sensitiveSuffixes = []string{
	".pem", ".key", ".p12", ".pfx", ".jks", ".keystore", ".kdbx", ".ppk", ".gpg", ".asc",
	".tfstate", ".tfstate.backup",
}

// secretDataExtensions are the files in which a name with "secret" or "credential"
// means content. Source files such as secret_store.go stay usable.
var secretDataExtensions = map[string]bool{
	"": true, ".json": true, ".yaml": true, ".yml": true, ".toml": true, ".ini": true,
	".conf": true, ".txt": true, ".env": true, ".properties": true,
}

// IsSensitivePath reports whether the file at vpath is likely to hold credentials.
// Local history does not store it, AI requests do not contain it, and checkpoints do
// not show its content. Case does not matter; a listed folder itself counts too.
func IsSensitivePath(vpath string) bool {
	clean := path.Clean("/" + strings.ToLower(strings.ReplaceAll(vpath, `\`, "/")))
	for _, segment := range strings.Split(clean, "/") {
		if sensitiveDirs[segment] {
			return true
		}
	}
	name := path.Base(clean)
	if sensitiveNames[name] {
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
	if !strings.Contains(name, "secret") && !strings.Contains(name, "credential") {
		return false
	}
	// ".credentials" is a hidden file without an extension, not an extension.
	return secretDataExtensions[path.Ext(strings.TrimLeft(name, "."))]
}

var privateKeyHeader = regexp.MustCompile(`-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----`)

// HasPrivateKey reports whether text contains the header of a PEM or PGP private key.
func HasPrivateKey(text string) bool {
	return privateKeyHeader.MatchString(text)
}
