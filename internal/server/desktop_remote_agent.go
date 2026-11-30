package server

import (
	"context"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"aurago/internal/desktop"
	"aurago/internal/remote"
)

// registerDesktopRemoteAgentRoutes registers the admin-only Quick Connect routes
// that install the AuraGo Remote agent on an SSH device.
func registerDesktopRemoteAgentRoutes(mux *http.ServeMux, s *Server) {
	opts := desktopRemoteAgentOptions(s)
	probe := desktop.HandleRemoteAgentProbe(s.InventoryDB, s.Vault, s.Logger, opts)
	mux.Handle("/api/desktop/remote-agent/probe", requireAdmin(s, withDesktopRemoteGuard(s, "desktop_remote_agent_probe", "", probe)))
	install := desktop.HandleRemoteAgentInstall(s.InventoryDB, s.Vault, s.Logger, opts)
	mux.Handle("/api/desktop/remote-agent/install", requireAdmin(s, withDesktopRemoteGuard(s, "desktop_remote_agent_install", "", install)))
}

// desktopRemoteAgentOptions wires Quick Connect's "install AuraGo Remote over
// SSH" flow to the Remote Control hub and the deploy/ agent binaries.
func desktopRemoteAgentOptions(s *Server) desktop.RemoteAgentInstallOptions {
	binaryPath := func(goos, goarch string) string {
		ext := ""
		if goos == "windows" {
			ext = ".exe"
		}
		return filepath.Join("deploy", fmt.Sprintf("aurago-remote_%s_%s%s", goos, goarch, ext))
	}
	return desktop.RemoteAgentInstallOptions{
		Enabled: func() bool { return s.RemoteHub != nil && s.RemoteHub.Enabled() },
		SupervisorURL: func(r *http.Request) (string, error) {
			return remoteDownloadSupervisorURL(s, r)
		},
		BinaryAvailable: func(goos, goarch string) bool {
			info, err := os.Stat(binaryPath(goos, goarch))
			return err == nil && info.Mode().IsRegular()
		},
		Personalize: func(r *http.Request, goos, goarch, deviceName string) (desktop.RemoteAgentPersonalized, error) {
			var out desktop.RemoteAgentPersonalized
			if s.RemoteHub == nil {
				return out, fmt.Errorf("remote control is not available")
			}
			generic, err := os.ReadFile(binaryPath(goos, goarch))
			if err != nil {
				return out, fmt.Errorf("read agent binary: %w", err)
			}
			supervisorURL, err := remoteDownloadSupervisorURL(s, r)
			if err != nil {
				return out, err
			}
			rawToken, err := generateRemoteToken()
			if err != nil {
				return out, fmt.Errorf("token generation failed: %w", err)
			}
			expires := time.Now().Add(1 * time.Hour).UTC().Format(time.RFC3339)
			enrollmentID, err := s.RemoteHub.IssueEnrollmentToken(rawToken, deviceName, expires)
			if err != nil {
				return out, fmt.Errorf("issue enrollment: %w", err)
			}
			personal, err := remote.BuildPersonalizedBinary(generic, remote.BinaryConfig{
				SupervisorURL: supervisorURL,
				EnrollToken:   rawToken,
				DeviceName:    deviceName,
			})
			if err != nil {
				discardRemoteEnrollment(s, enrollmentID)
				return out, fmt.Errorf("personalize agent binary: %w", err)
			}
			return desktop.RemoteAgentPersonalized{Binary: personal, EnrollmentID: enrollmentID, Secrets: []string{rawToken}}, nil
		},
		Discard: func(enrollmentID string) { discardRemoteEnrollment(s, enrollmentID) },
		WaitConnected: func(ctx context.Context, enrollmentID string) (string, bool) {
			return waitRemoteEnrollmentConnected(ctx, s, enrollmentID)
		},
		Audit: func(r *http.Request, event string, fields map[string]string) {
			if s.DesktopService == nil || r == nil {
				return
			}
			details := map[string]any{"method": r.Method, "path": r.URL.Path}
			for k, v := range fields {
				details[k] = v
			}
			_ = s.DesktopService.AuditWithRequest(r.Context(), event, strings.TrimSpace(fields["device_id"]), details, desktop.SourceUser, desktopAuditRequestInfo(s, r))
		},
	}
}

// discardRemoteEnrollment kills an enrollment that will not be used: an unused
// row is deleted and its MAC key leaves the vault. A consumed row is untouched.
func discardRemoteEnrollment(s *Server, enrollmentID string) {
	if s == nil || s.RemoteHub == nil || enrollmentID == "" {
		return
	}
	if db := s.RemoteHub.DB(); db != nil {
		if _, err := db.Exec(`DELETE FROM remote_enrollments WHERE id = ? AND used = 0`, enrollmentID); err != nil && s.Logger != nil {
			s.Logger.Warn("Failed to delete unused remote enrollment", "enrollment_id", enrollmentID, "error", err)
		}
	}
	s.RemoteHub.DiscardEnrollmentKey(enrollmentID)
}

// waitRemoteEnrollmentConnected polls until the enrollment was consumed by a
// device and that device is connected, or ctx ends.
func waitRemoteEnrollmentConnected(ctx context.Context, s *Server, enrollmentID string) (string, bool) {
	if s == nil || s.RemoteHub == nil || s.RemoteHub.DB() == nil {
		return "", false
	}
	deviceID := ""
	ticker := time.NewTicker(500 * time.Millisecond)
	defer ticker.Stop()
	for {
		if deviceID == "" {
			var used int
			var by string
			if err := s.RemoteHub.DB().QueryRowContext(ctx, `SELECT used, used_by_device FROM remote_enrollments WHERE id = ?`, enrollmentID).Scan(&used, &by); err == nil && used != 0 {
				deviceID = by
			}
		}
		if deviceID != "" && s.RemoteHub.IsConnected(deviceID) {
			return deviceID, true
		}
		select {
		case <-ctx.Done():
			return deviceID, false
		case <-ticker.C:
		}
	}
}
