package security

import (
	"crypto/hkdf"
	"crypto/sha256"
	"errors"
	"fmt"
)

// DeriveKey returns 32 bytes that belong to label: always the same ones for the same master key,
// and of no use for finding that key or the one of another label. Nothing is read or written.
// Every purpose needs a label of its own. EncryptFile derives with a salt, so its labels are apart
// from these.
func (v *Vault) DeriveKey(label string) ([]byte, error) {
	if label == "" {
		return nil, errors.New("a derived key needs a label")
	}
	key, err := hkdf.Key(sha256.New, v.key, nil, label, 32)
	if err != nil {
		return nil, fmt.Errorf("derive a key: %w", err)
	}
	return key, nil
}
