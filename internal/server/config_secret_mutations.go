package server

import (
	"errors"
	"fmt"
	"log/slog"
	"os"

	"aurago/internal/config"
	"aurago/internal/security"
)

// Both the legacy writer and setup's staged writes use the same field extraction.
type configSecretWriter interface {
	WriteSecret(string, string) error
}

type configSecretMutations []vaultMutation

func (mutations *configSecretMutations) WriteSecret(key, value string) error {
	*mutations = append(*mutations, vaultMutation{key: key, value: value})
	return nil
}

func configSecretWriterMissing(writer configSecretWriter) bool {
	vault, isVault := writer.(*security.Vault)
	return writer == nil || isVault && vault == nil
}

// prepareConfigSecrets strips credentials without touching the Vault. The
// shared config transaction applies these writes only after saving the YAML.
func prepareConfigSecrets(patch map[string]interface{}, logger *slog.Logger) ([]vaultMutation, error) {
	var mutations configSecretMutations
	if err := extractRecursive(patch, "", &mutations, logger); err != nil {
		return nil, err
	}
	return mutations, nil
}

func (mutations *configSecretMutations) stageCameraChanges(changes []go2RTCSourceChange) error {
	for _, change := range changes {
		key := go2RTCChangeKey(change)
		if key == "" {
			return fmt.Errorf("invalid camera or account ID")
		}
		if !change.Delete {
			if change.Value == "" {
				return fmt.Errorf("empty camera credential")
			}
			security.RegisterSensitive(change.Value)
		}
		*mutations = append(*mutations, vaultMutation{key: key, value: change.Value, delete: change.Delete})
	}
	return nil
}

// The config writer lock covers both files. Publish only the final operation per
// key in one Vault replacement and restore the old YAML if that replacement fails.
func (mutations configSecretMutations) save(path string, next, previous []byte, perm os.FileMode, vault *security.Vault) error {
	if err := config.WriteFileAtomic(path, next, perm); err != nil {
		return err
	}
	if len(mutations) == 0 {
		return nil
	}
	last := make(map[string]vaultMutation, len(mutations))
	for _, m := range mutations {
		last[m.key] = m
	}
	set := make(map[string]string)
	var remove []string
	for key, m := range last {
		if m.delete {
			remove = append(remove, key)
		} else {
			set[key] = m.value
		}
	}
	if err := vault.WriteSecrets(set, remove); err != nil {
		return errors.Join(fmt.Errorf("save config credentials: %w", err), config.WriteFileAtomic(path, previous, perm))
	}
	return nil
}
