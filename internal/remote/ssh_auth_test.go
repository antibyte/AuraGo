package remote

import (
	"errors"
	"testing"

	"golang.org/x/crypto/ssh"
)

func TestSSHAuthMethodNeverSendsKeyMaterialAsPassword(t *testing.T) {
	for _, secret := range []string{
		"-----BEGIN OPENSSH PRIVATE KEY-----\nbroken\n-----END OPENSSH PRIVATE KEY-----",
		"PuTTY-User-Key-File-3: ssh-ed25519\nEncryption: aes256-cbc",
		"---- BEGIN SSH2 ENCRYPTED PRIVATE KEY ----",
	} {
		config := &ssh.ClientConfig{}
		if err := SetSSHAuth(config, []byte(secret), nil); !errors.Is(err, ErrSSHKeyUnusable) || config.Auth != nil {
			t.Errorf("%.20q: methods %v, err %v", secret, config.Auth, err)
		}
		if _, err := GetSSHConfig("u", []byte(secret)); !errors.Is(err, ErrSSHKeyUnusable) {
			t.Errorf("GetSSHConfig(%.20q) err = %v", secret, err)
		}
	}
	config := &ssh.ClientConfig{}
	if err := SetSSHAuth(config, []byte("correct horse"), nil); err != nil || len(config.Auth) != 2 {
		t.Fatalf("password: %v %v", config.Auth, err)
	}
}
