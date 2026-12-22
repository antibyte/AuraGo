package remote

import (
	"errors"
	"testing"
)

func TestSSHAuthMethodNeverSendsKeyMaterialAsPassword(t *testing.T) {
	for _, secret := range []string{
		"-----BEGIN OPENSSH PRIVATE KEY-----\nbroken\n-----END OPENSSH PRIVATE KEY-----",
		"PuTTY-User-Key-File-3: ssh-ed25519\nEncryption: aes256-cbc",
		"---- BEGIN SSH2 ENCRYPTED PRIVATE KEY ----",
	} {
		if method, err := SSHAuthMethod([]byte(secret)); !errors.Is(err, ErrSSHKeyUnusable) || method != nil {
			t.Errorf("%.20q: method %v, err %v", secret, method, err)
		}
		if _, err := GetSSHConfig("u", []byte(secret)); !errors.Is(err, ErrSSHKeyUnusable) {
			t.Errorf("GetSSHConfig(%.20q) err = %v", secret, err)
		}
	}
	if method, err := SSHAuthMethod([]byte("correct horse")); err != nil || method == nil {
		t.Fatalf("password: %v %v", method, err)
	}
}
