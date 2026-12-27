package server

import (
	"context"
	"crypto/x509"
	"encoding/pem"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"aurago/internal/config"
	"aurago/internal/security"
	"aurago/internal/systemguard"
)

func systemGuardFiles(cfg *config.Config, tls *TLSConfig) map[string]string {
	data := cfg.Directories.DataDir
	files := map[string]string{"data_permissions": data}
	if data != "" {
		files["token_permissions"] = filepath.Join(data, "tokens.json")
	}
	if cfg.ConfigPath != "" {
		files["env_permissions"] = filepath.Join(filepath.Dir(cfg.ConfigPath), ".env")
	}
	if tls.KeyFile != "" {
		files["key_permissions"] = tls.KeyFile
	}
	return files
}

// The local autocert cache combines the leaf and its private key in one file.
func systemGuardTLSFiles(cfg *config.Config) *TLSConfig {
	tls := NewTLSConfigFromConfig(cfg, cfg.Directories.DataDir)
	if tls.Mode == TLSModeAuto {
		domain := strings.ToLower(strings.TrimSpace(tls.Domain))
		if domain != "." && filepath.IsLocal(domain) && filepath.Base(domain) == domain && !strings.ContainsAny(domain, "/\\:") {
			path := filepath.Join(tls.CertDir, domain)
			if _, err := os.Stat(path); os.IsNotExist(err) {
				path += "+rsa"
			}
			tls.CertFile, tls.KeyFile = path, path
		}
	}
	return tls
}

// Only parse the public leaf from a bounded local PEM. Never initiate ACME issuance.
func systemGuardCertificate(path string) *x509.Certificate {
	const limit = 1 << 20
	info, err := os.Stat(path)
	if err != nil || !info.Mode().IsRegular() || info.Size() > limit {
		return nil
	}
	f, err := os.Open(path)
	if err != nil {
		return nil
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, limit+1))
	if err != nil || len(data) > limit {
		return nil
	}
	for {
		block, rest := pem.Decode(data)
		if block == nil {
			return nil
		}
		if block.Type == "CERTIFICATE" {
			cert, _ := x509.ParseCertificate(block.Bytes)
			return cert
		}
		data = rest
	}
}

func checkSystemGuardTLS(r *systemguard.Report, tls *TLSConfig, now time.Time) []systemguard.Reference {
	const source = "certificate"
	if !tls.IsTLSActive() {
		return nil
	}
	cert := systemGuardCertificate(tls.CertFile)
	if cert == nil {
		r.AddCheck(source, systemguard.StatusUnknown)
		return nil
	}
	start := len(r.Findings)
	fingerprint := systemguard.Key(string(cert.Raw))
	if now.Before(cert.NotBefore) || !now.Before(cert.NotAfter) || cert.NotAfter.Sub(now) <= 30*24*time.Hour {
		f := systemguard.Finding{Check: source, Subject: fingerprint, Code: "cert_due", Severity: SevWarning, Detail: cert.NotAfter.UTC().Format("2006-01-02")}
		if now.Before(cert.NotBefore) || !now.Before(cert.NotAfter) {
			f.Code, f.Severity = "cert_invalid", SevCritical
			f.Detail = cert.NotBefore.UTC().Format("2006-01-02") + " – " + f.Detail
		}
		r.Findings = append(r.Findings, f)
	}
	r.Result(source, start)
	return []systemguard.Reference{{Key: fingerprint, Label: cert.NotAfter.UTC().Format("2006-01-02")}}
}

func checkSystemGuardTokens(r *systemguard.Report, tm *security.TokenManager, now time.Time) {
	const source = "api_tokens"
	if tm == nil || tm.LoadError() != nil {
		r.AddCheck(source, systemguard.StatusUnknown)
		return
	}
	start := len(r.Findings)
	groups := map[string][]string{}
	for _, token := range tm.List() {
		if !token.Enabled || token.ExpiresAt != nil && !token.ExpiresAt.After(now) {
			continue
		}
		privileged := slices.Contains(token.Scopes, "admin") || slices.Contains(token.Scopes, desktopScopeAdmin) || slices.Contains(token.Scopes, desktopRemoteScopeAll)
		if privileged {
			groups["token_privileged"] = append(groups["token_privileged"], token.ID)
		}
		if token.ExpiresAt == nil {
			groups["token_unlimited"] = append(groups["token_unlimited"], token.ID)
		}
		used := token.CreatedAt
		if token.LastUsedAt != nil {
			used = *token.LastUsedAt
		}
		if !used.IsZero() && now.Sub(used) >= 90*24*time.Hour {
			groups["token_idle"] = append(groups["token_idle"], token.ID)
		}
	}
	for _, code := range []string{"token_unlimited", "token_idle", "token_privileged"} {
		ids := groups[code]
		if len(ids) == 0 {
			continue
		}
		slices.Sort(ids)
		severity := SevWarning
		if code == "token_privileged" {
			severity = SevInfo
		}
		r.Findings = append(r.Findings, systemguard.Finding{Check: source, Code: code, Severity: severity, Detail: fmt.Sprintf("× %d", len(ids)), Subject: systemguard.Key(ids...)})
	}
	r.Result(source, start)
}

func (s *Server) checkSystemGuardConfig(ctx context.Context, r *systemguard.Report, cfg *config.Config) []systemguard.Reference {
	start := len(r.Findings)
	for _, hint := range CheckSecurity(cfg) {
		r.Findings = append(r.Findings, systemguard.Finding{Check: "aurago_config", Code: hint.ID, Severity: hint.Severity, Title: security.Scrub(hint.Title), Description: security.Scrub(hint.Description)})
	}
	r.Result("aurago_config", start)
	if s.InvasionDB != nil || cfg.InvasionControl.Enabled {
		hints, err := activeNestSecurityHints(ctx, s.InvasionDB)
		if err != nil {
			r.AddCheck("invasion", systemguard.StatusUnknown)
		} else {
			start = len(r.Findings)
			for _, h := range hints {
				r.AddFinding("invasion", h.ID, h.Severity)
			}
			r.Result("invasion", start)
		}
	}
	names := dangerZoneCapabilities(cfg)
	for name, weak := range map[string]bool{
		"auth.enabled":                     !cfg.Auth.Enabled,
		"auth.second_factor":               !cfg.Auth.TOTPEnabled && webAuthnPasswordLoginAllowed(webAuthnAuth{Config: cfg.Auth.WebAuthn}),
		"server.https.enabled":             !cfg.Server.HTTPS.Enabled,
		"llm_guardian.enabled":             !cfg.LLMGuardian.Enabled,
		"guardian.injection_guard.enabled": !cfg.Guardian.InjectionGuard.Enabled,
		"docker.readonly":                  cfg.Docker.Enabled && !cfg.Docker.ReadOnly,
	} {
		if weak {
			names = append(names, name+" = false")
		}
	}
	slices.Sort(names)
	var refs []systemguard.Reference
	for _, name := range names {
		if !strings.HasSuffix(name, " = false") {
			name += " = true"
		}
		refs = append(refs, systemguard.Reference{Key: name, Label: name})
	}
	return refs
}
