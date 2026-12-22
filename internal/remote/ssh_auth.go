package remote

import (
	"bytes"
	"errors"

	"golang.org/x/crypto/ssh"
)

// CodeSSHKeyUnusable is the stable machine code that goes with ErrSSHKeyUnusable.
const CodeSSHKeyUnusable = "ssh_key_unusable"

// ErrSSHKeyUnusable marks a stored secret that is private key material but
// cannot sign. The message never contains any part of the key.
var ErrSSHKeyUnusable = errors.New("the stored SSH private key could not be used (passphrase-protected or unsupported key format)")

// privateKeyMarkers identify private key files that ssh.ParsePrivateKey may
// refuse: PEM and OpenSSH, PuTTY, and the SSH2 (RFC 4716 style) export format.
var privateKeyMarkers = [][]byte{
	[]byte("-----BEGIN"),
	[]byte("PuTTY-User-Key-File-"),
	[]byte("---- BEGIN SSH2"),
}

// IsSSHPrivateKeyMaterial reports whether secret looks like a private key file.
func IsSSHPrivateKeyMaterial(secret []byte) bool {
	for _, marker := range privateKeyMarkers {
		if bytes.Contains(secret, marker) {
			return true
		}
	}
	return false
}

// SSHAuthMethod is the single rule for a stored SSH secret: a readable private
// key signs, unreadable key material fails with ErrSSHKeyUnusable, and only
// everything else is sent to the host as a password.
func SSHAuthMethod(secret []byte) (ssh.AuthMethod, error) {
	if signer, err := ssh.ParsePrivateKey(secret); err == nil {
		return ssh.PublicKeys(signer), nil
	}
	if IsSSHPrivateKeyMaterial(secret) {
		return nil, ErrSSHKeyUnusable
	}
	return ssh.Password(string(secret)), nil
}
