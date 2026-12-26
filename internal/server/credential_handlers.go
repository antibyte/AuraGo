package server

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"

	"aurago/internal/credentials"
	"aurago/internal/security"

	"aurago/internal/uid"
)

type credentialRequest struct {
	Name            string `json:"name"`
	Type            string `json:"type"`
	Host            string `json:"host"`
	Username        string `json:"username"`
	Description     string `json:"description"`
	CertificateMode string `json:"certificate_mode"`
	Password        string `json:"password"`
	CertificateText string `json:"certificate_text"`
	Token           string `json:"token"`
	// nil = omitted: false on create, unchanged on update.
	AllowPython           *bool `json:"allow_python"`
	AllowVirtualComputers *bool `json:"allow_virtual_computers"`
}

func handleListCredentials(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if s.InventoryDB == nil {
			jsonError(w, "inventory database not configured", http.StatusServiceUnavailable)
			return
		}

		items, err := credentials.List(s.InventoryDB)
		if err != nil {
			jsonLoggedError(w, s.Logger, http.StatusInternalServerError, "Failed to list credentials", "Failed to list credentials", err)
			return
		}
		if items == nil {
			items = []credentials.Record{}
		}

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(items)
	}
}

func handleGetCredential(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if s.InventoryDB == nil {
			jsonError(w, "inventory database not configured", http.StatusServiceUnavailable)
			return
		}

		id := strings.TrimPrefix(r.URL.Path, "/api/credentials/")
		if id == "" {
			jsonError(w, "credential id required", http.StatusBadRequest)
			return
		}

		item, err := credentials.GetByID(s.InventoryDB, id)
		if err != nil {
			if strings.Contains(err.Error(), "not found") {
				jsonCodedError(w, "credential_not_found", "credential not found", http.StatusNotFound)
			} else {
				jsonLoggedError(w, s.Logger, http.StatusInternalServerError, "Failed to load credential", "Failed to load credential", err, "credential_id", id)
			}
			return
		}

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(item)
	}
}

func handleCreateCredential(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if s.InventoryDB == nil {
			jsonError(w, "inventory database not configured", http.StatusServiceUnavailable)
			return
		}
		if s.Vault == nil {
			jsonError(w, "vault not configured", http.StatusServiceUnavailable)
			return
		}

		var req credentialRequest
		if err := decodeJSONRequest(w, r, &req, s); err != nil {
			jsonError(w, "invalid JSON", jsonDecodeStatus(err))
			return
		}

		rec := credentials.Record{
			Name:                  strings.TrimSpace(req.Name),
			Type:                  strings.TrimSpace(req.Type),
			Host:                  strings.TrimSpace(req.Host),
			Username:              strings.TrimSpace(req.Username),
			Description:           strings.TrimSpace(req.Description),
			CertificateMode:       strings.TrimSpace(req.CertificateMode),
			AllowPython:           req.AllowPython != nil && *req.AllowPython,
			AllowVirtualComputers: req.AllowVirtualComputers != nil && *req.AllowVirtualComputers,
		}
		if err := validateCredentialRequest(rec); err != nil {
			message := credentialValidationMessage(err)
			jsonCodedError(w, credentialValidationCode(message), message, http.StatusBadRequest)
			return
		}

		// Passwords must match the value used by a one-time sign-in, including spaces.
		password := req.Password
		certificate := strings.TrimSpace(req.CertificateText)
		token := strings.TrimSpace(req.Token)
		if password != "" {
			rec.PasswordVaultID = "credential_password_" + uid.NewString()
			security.RegisterSensitive(password)
			if err := s.Vault.WriteSecret(rec.PasswordVaultID, password); err != nil {
				jsonError(w, "failed to store password in vault", http.StatusInternalServerError)
				return
			}
		}
		if certificate != "" {
			rec.CertificateVaultID = "credential_certificate_" + uid.NewString()
			security.RegisterSensitive(certificate)
			if err := s.Vault.WriteSecret(rec.CertificateVaultID, certificate); err != nil {
				if rec.PasswordVaultID != "" {
					_ = s.Vault.DeleteSecret(rec.PasswordVaultID)
				}
				jsonError(w, "failed to store certificate in vault", http.StatusInternalServerError)
				return
			}
		}
		if token != "" {
			rec.TokenVaultID = "credential_token_" + uid.NewString()
			security.RegisterSensitive(token)
			if err := s.Vault.WriteSecret(rec.TokenVaultID, token); err != nil {
				if rec.PasswordVaultID != "" {
					_ = s.Vault.DeleteSecret(rec.PasswordVaultID)
				}
				if rec.CertificateVaultID != "" {
					_ = s.Vault.DeleteSecret(rec.CertificateVaultID)
				}
				jsonError(w, "failed to store token in vault", http.StatusInternalServerError)
				return
			}
		}

		id, err := credentials.Create(s.InventoryDB, rec)
		if err != nil {
			if rec.PasswordVaultID != "" {
				_ = s.Vault.DeleteSecret(rec.PasswordVaultID)
			}
			if rec.CertificateVaultID != "" {
				_ = s.Vault.DeleteSecret(rec.CertificateVaultID)
			}
			if rec.TokenVaultID != "" {
				_ = s.Vault.DeleteSecret(rec.TokenVaultID)
			}
			jsonLoggedError(w, s.Logger, http.StatusInternalServerError, "Failed to create credential", "Failed to create credential", err, "credential_name", rec.Name)
			return
		}

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusCreated)
		json.NewEncoder(w).Encode(map[string]string{"id": id})
	}
}

func handleUpdateCredential(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPut {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if s.InventoryDB == nil {
			jsonError(w, "inventory database not configured", http.StatusServiceUnavailable)
			return
		}
		if s.Vault == nil {
			jsonError(w, "vault not configured", http.StatusServiceUnavailable)
			return
		}

		id := strings.TrimPrefix(r.URL.Path, "/api/credentials/")
		if id == "" {
			jsonError(w, "credential id required", http.StatusBadRequest)
			return
		}

		existing, err := credentials.GetByID(s.InventoryDB, id)
		if err != nil {
			if strings.Contains(err.Error(), "not found") {
				jsonCodedError(w, "credential_not_found", "credential not found", http.StatusNotFound)
			} else {
				jsonLoggedError(w, s.Logger, http.StatusInternalServerError, "Failed to load credential", "Failed to load credential", err, "credential_id", id)
			}
			return
		}

		var req credentialRequest
		if err := decodeJSONRequest(w, r, &req, s); err != nil {
			jsonError(w, "invalid JSON", jsonDecodeStatus(err))
			return
		}

		existing.Name = strings.TrimSpace(req.Name)
		existing.Type = strings.TrimSpace(req.Type)
		existing.Host = strings.TrimSpace(req.Host)
		existing.Username = strings.TrimSpace(req.Username)
		existing.Description = strings.TrimSpace(req.Description)
		existing.CertificateMode = strings.TrimSpace(req.CertificateMode)
		if req.AllowPython != nil {
			existing.AllowPython = *req.AllowPython
		}
		if req.AllowVirtualComputers != nil {
			existing.AllowVirtualComputers = *req.AllowVirtualComputers
		}
		if err := validateCredentialRequest(existing); err != nil {
			message := credentialValidationMessage(err)
			jsonCodedError(w, credentialValidationCode(message), message, http.StatusBadRequest)
			return
		}

		if password := req.Password; password != "" {
			if existing.PasswordVaultID == "" {
				existing.PasswordVaultID = "credential_password_" + uid.NewString()
			}
			security.RegisterSensitive(password)
			if err := s.Vault.WriteSecret(existing.PasswordVaultID, password); err != nil {
				jsonError(w, "failed to store password in vault", http.StatusInternalServerError)
				return
			}
		}

		if certificate := strings.TrimSpace(req.CertificateText); certificate != "" {
			if existing.CertificateVaultID == "" {
				existing.CertificateVaultID = "credential_certificate_" + uid.NewString()
			}
			security.RegisterSensitive(certificate)
			if err := s.Vault.WriteSecret(existing.CertificateVaultID, certificate); err != nil {
				jsonError(w, "failed to store certificate in vault", http.StatusInternalServerError)
				return
			}
		}

		if token := strings.TrimSpace(req.Token); token != "" {
			if existing.TokenVaultID == "" {
				existing.TokenVaultID = "credential_token_" + uid.NewString()
			}
			security.RegisterSensitive(token)
			if err := s.Vault.WriteSecret(existing.TokenVaultID, token); err != nil {
				jsonError(w, "failed to store token in vault", http.StatusInternalServerError)
				return
			}
		}

		if err := credentials.Update(s.InventoryDB, existing); err != nil {
			if strings.Contains(err.Error(), "not found") {
				jsonCodedError(w, "credential_not_found", "credential not found", http.StatusNotFound)
			} else {
				jsonLoggedError(w, s.Logger, http.StatusInternalServerError, "Failed to update credential", "Failed to update credential", err, "credential_id", id)
			}
			return
		}

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]string{"status": "ok"})
	}
}

func handleDeleteCredential(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodDelete {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if s.InventoryDB == nil {
			jsonError(w, "inventory database not configured", http.StatusServiceUnavailable)
			return
		}

		id := strings.TrimPrefix(r.URL.Path, "/api/credentials/")
		if id == "" {
			jsonError(w, "credential id required", http.StatusBadRequest)
			return
		}

		item, err := credentials.GetByID(s.InventoryDB, id)
		if err != nil {
			if strings.Contains(err.Error(), "not found") {
				jsonCodedError(w, "credential_not_found", "credential not found", http.StatusNotFound)
			} else {
				jsonLoggedError(w, s.Logger, http.StatusInternalServerError, "Failed to load credential", "Failed to load credential", err, "credential_id", id)
			}
			return
		}

		if err := credentials.Delete(s.InventoryDB, id); err != nil {
			if strings.Contains(err.Error(), "not found") {
				jsonCodedError(w, "credential_not_found", "credential not found", http.StatusNotFound)
			} else {
				jsonLoggedError(w, s.Logger, http.StatusInternalServerError, "Failed to delete credential", "Failed to delete credential", err, "credential_id", id)
			}
			return
		}

		deleteCredentialVaultSecrets(s, item)

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]string{"status": "ok"})
	}
}

// deleteCredentialVaultSecrets removes the secrets of a deleted credential.
func deleteCredentialVaultSecrets(s *Server, rec credentials.Record) {
	if s.Vault == nil {
		return
	}
	for _, id := range []string{rec.PasswordVaultID, rec.CertificateVaultID, rec.TokenVaultID} {
		if id != "" {
			_ = s.Vault.DeleteSecret(id)
		}
	}
}

func validateCredentialRequest(rec credentials.Record) error {
	if strings.TrimSpace(rec.Name) == "" {
		return fmt.Errorf("name is required")
	}
	typ := strings.ToLower(strings.TrimSpace(rec.Type))
	if typ == "" {
		typ = "ssh"
	}
	if !credentials.ValidCredentialTypes[typ] {
		return fmt.Errorf("unsupported credential type")
	}
	if typ == "ssh" && strings.TrimSpace(rec.Host) == "" {
		return fmt.Errorf("host is required for SSH credentials")
	}
	return credentials.ValidateUsername(typ, rec.Username)
}

func credentialValidationMessage(err error) string {
	if err == nil {
		return "Invalid credential configuration"
	}
	switch err.Error() {
	case "name is required",
		"unsupported credential type",
		"host is required for SSH credentials",
		"username is required":
		return err.Error()
	default:
		return "Invalid credential configuration"
	}
}

// credentialValidationCode is the stable code of a validation message.
func credentialValidationCode(message string) string {
	switch message {
	case "name is required":
		return "name_required"
	case "host is required for SSH credentials":
		return "host_required"
	case "username is required":
		return "username_required"
	case "unsupported credential type":
		return "credential_type_invalid"
	default:
		return "credential_invalid"
	}
}

// jsonCodedError is jsonError with a machine code next to the text.
func jsonCodedError(w http.ResponseWriter, code, message string, status int) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": message, "code": code})
}

func handleListPythonAccessibleCredentials(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if s.InventoryDB == nil {
			jsonError(w, "inventory database not configured", http.StatusServiceUnavailable)
			return
		}

		items, err := credentials.ListPythonAccessible(s.InventoryDB)
		if err != nil {
			jsonLoggedError(w, s.Logger, http.StatusInternalServerError, "Failed to list Python-accessible credentials", "Failed to list Python-accessible credentials", err)
			return
		}
		if items == nil {
			items = []credentials.Record{}
		}

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(items)
	}
}

func handleExportCredential(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if s.InventoryDB == nil {
			jsonError(w, "inventory database not configured", http.StatusServiceUnavailable)
			return
		}
		if s.Vault == nil {
			jsonError(w, "vault not configured", http.StatusServiceUnavailable)
			return
		}

		id := strings.TrimPrefix(r.URL.Path, "/api/credentials/export/")
		if id == "" {
			jsonError(w, "credential id required", http.StatusBadRequest)
			return
		}

		secretType := r.URL.Query().Get("type")
		if secretType != "password" && secretType != "certificate" {
			jsonError(w, "type must be 'password' or 'certificate'", http.StatusBadRequest)
			return
		}

		item, err := credentials.GetByID(s.InventoryDB, id)
		if err != nil {
			if strings.Contains(err.Error(), "not found") {
				jsonCodedError(w, "credential_not_found", "credential not found", http.StatusNotFound)
			} else {
				jsonLoggedError(w, s.Logger, http.StatusInternalServerError, "Failed to load credential", "Failed to load credential", err, "credential_id", id)
			}
			return
		}

		var vaultID string
		switch secretType {
		case "password":
			vaultID = item.PasswordVaultID
		case "certificate":
			vaultID = item.CertificateVaultID
		}

		if vaultID == "" {
			jsonError(w, "no "+secretType+" stored for this credential", http.StatusNotFound)
			return
		}

		secret, err := s.Vault.ReadSecret(vaultID)
		if err != nil {
			jsonLoggedError(w, s.Logger, http.StatusInternalServerError, "Failed to read vault secret", "Failed to read vault secret", err, "credential_id", id)
			return
		}

		filename := item.Name
		if secretType == "certificate" {
			filename = filename + "_key.pem"
		} else {
			filename = filename + ".txt"
		}
		// Sanitize filename
		filename = strings.Map(func(r rune) rune {
			if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '_' || r == '-' || r == '.' {
				return r
			}
			return '_'
		}, filename)

		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Content-Disposition", "attachment; filename=\""+filename+"\"")
		json.NewEncoder(w).Encode(map[string]string{"content": secret})
	}
}
