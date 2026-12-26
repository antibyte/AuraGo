package tools

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"aurago/internal/config"
)

// Upgrade only exact former defaults, including those saved by the configuration UI.
const (
	go2RTCDefaultImage110       = "alexxit/go2rtc:1.10.0@sha256:1908d097d1747e52abc5d17b337869d8bc7c3929938b7d26606550b23287752f"
	previousGo2RTCDefaultImage  = "alexxit/go2rtc:1.9.14@sha256:675c318b23c06fd862a61d262240c9a63436b4050d177ffc68a32710d9e05bae"
	go2RTCHardwareImage110      = "alexxit/go2rtc:1.10.0-hardware@sha256:4d33ef8ef16436ec99f0986a2b2ec97eb2a3993de2c6e92f4032de55fb8da4af"
	previousGo2RTCHardwareImage = "alexxit/go2rtc:1.9.14-hardware@sha256:7fce3ffefe663753510ff4671d8b7496dead49b46c87392898ddef152c25687d"
)

func Go2RTCBaseImageFor(cfg config.Go2RTCConfig) string {
	switch cfg.Image {
	case previousGo2RTCDefaultImage, go2RTCDefaultImage110:
		cfg.Image = config.Go2RTCDefaultImage
	case previousGo2RTCHardwareImage, go2RTCHardwareImage110:
		cfg.Image = config.Go2RTCHardwareImage
	}
	if cfg.Hardware.Backend != "" && cfg.Hardware.Backend != "software" && (cfg.Image == "" || cfg.Image == config.Go2RTCDefaultImage || cfg.Image == config.Go2RTCHardwareImage) {
		return config.Go2RTCHardwareImage
	}
	if cfg.Image == "" {
		return config.Go2RTCDefaultImage
	}
	return cfg.Image
}

func validateGo2RTCGPUHost(docker DockerConfig, cfg config.Go2RTCConfig) error {
	if cfg.Hardware.Backend == "" || cfg.Hardware.Backend == "software" {
		return nil
	}
	data, code, err := dockerRequest(docker, http.MethodGet, "/info", "")
	if err != nil || code != http.StatusOK {
		return fmt.Errorf("GPU transcoding requires readable Docker host information")
	}
	var info struct {
		OSType       string
		Architecture string
	}
	if json.Unmarshal(data, &info) != nil || info.OSType != "linux" || (info.Architecture != "x86_64" && info.Architecture != "amd64") {
		return fmt.Errorf("GPU transcoding requires a Linux amd64 Docker host")
	}
	return nil
}

func addGo2RTCGPUDevices(host, payload map[string]interface{}, cfg config.Go2RTCConfig) {
	if cfg.Hardware.Backend != "cuda" {
		env, _ := payload["Env"].([]string)
		payload["Env"] = append(env, "NVIDIA_VISIBLE_DEVICES=void")
	}
	switch cfg.Hardware.Backend {
	case "vaapi":
		host["Devices"] = []map[string]string{{"PathOnHost": cfg.Hardware.RenderNode, "PathInContainer": "/dev/dri/renderD128", "CgroupPermissions": "rw"}}
		host["GroupAdd"] = []string{cfg.Hardware.RenderGroup}
	case "cuda":
		host["DeviceRequests"] = []map[string]interface{}{{"Driver": "nvidia", "DeviceIDs": []string{cfg.Hardware.DeviceID}, "Capabilities": [][]string{{"gpu", "video", "compute", "utility"}}}}
		env, _ := payload["Env"].([]string)
		payload["Env"] = append(env, "NVIDIA_VISIBLE_DEVICES="+cfg.Hardware.DeviceID, "NVIDIA_DRIVER_CAPABILITIES=video,compute,utility")
	}
}

type Go2RTCHardwareResult struct {
	Backend    string `json:"backend"`
	Verified   bool   `json:"verified"`
	VerifiedAt string `json:"verified_at,omitempty"`
	ErrorCode  string `json:"error_code,omitempty"`
}

// CheckHardware is an explicit administrator action; ordinary status reads do
// not launch an encoder probe or create/reconfigure a container.
func (m *Go2RTCManager) CheckHardware(ctx context.Context) (Go2RTCHardwareResult, error) {
	cfg := m.Config()
	if cfg.Hardware.Backend == "" || cfg.Hardware.Backend == "software" {
		return Go2RTCHardwareResult{Backend: "software", Verified: true}, nil
	}
	// Configure owns lifecycleMu through publishing both config and media state.
	// Capture one identity before the network call, including its ABA generation.
	if !m.lifecycleMu.TryLock() {
		return Go2RTCHardwareResult{Backend: cfg.Hardware.Backend, ErrorCode: "hardware_busy"}, fmt.Errorf("camera lifecycle update is in progress")
	}
	cfg = m.Config()
	path, key := m.hardwareCache(cfg)
	m.mediaMu.Lock()
	generation := m.hardwareGeneration
	m.mediaMu.Unlock()
	m.lifecycleMu.Unlock()
	backend := cfg.Hardware.Backend
	if backend == "" {
		backend = "software"
	}
	result := Go2RTCHardwareResult{Backend: backend}
	if backend == "software" {
		result.Verified = true
		return result, nil
	}
	var probe struct {
		Sources []struct {
			Name string `json:"name"`
			URL  string `json:"url"`
		} `json:"sources"`
	}
	probeErr := m.requestJSON(ctx, http.MethodGet, "/api/ffmpeg/hardware", nil, &probe, 1<<20)
	for _, source := range probe.Sources {
		if probeErr == nil && source.Name == "OK" && strings.Contains(source.URL, "#video=h264#hardware="+backend) {
			result.Verified = true
		}
	}
	// Keep config changes out of validation and persistence, not the slow probe.
	if !m.lifecycleMu.TryLock() {
		result.Verified = false
		result.ErrorCode = "hardware_busy"
		return result, fmt.Errorf("camera lifecycle changed during hardware probe")
	}
	defer m.lifecycleMu.Unlock()
	m.mediaMu.Lock()
	if m.hardwareKey != key || m.hardwareGeneration != generation || m.mediaClosed {
		m.mediaMu.Unlock()
		result.Verified = false
		result.ErrorCode = "hardware_changed"
		return result, fmt.Errorf("hardware configuration changed during probe")
	}
	m.hardwareVerified = result.Verified
	m.hardwareVerifiedAt = ""
	if result.Verified {
		m.hardwareVerifiedAt = time.Now().UTC().Format(time.RFC3339)
		result.VerifiedAt = m.hardwareVerifiedAt
	}
	m.mediaMu.Unlock()
	if probeErr != nil {
		m.clearHardwareVerification(path)
		result.ErrorCode = "hardware_probe_unavailable"
		return result, fmt.Errorf("camera hardware probe unavailable")
	}
	if !result.Verified {
		m.clearHardwareVerification(path)
		result.ErrorCode = "hardware_encoder_unavailable"
		return result, fmt.Errorf("selected hardware H.264 encoder is unavailable")
	}
	m.saveHardwareVerification(path, key, result.VerifiedAt)
	return result, nil
}

func go2RTCHardwareKey(cfg config.Go2RTCHardwareConfig) string {
	data, _ := json.Marshal(cfg)
	return string(data)
}

func (m *Go2RTCManager) HardwareStatus() Go2RTCHardwareResult {
	cfg := m.Config()
	backend := cfg.Hardware.Backend
	if backend == "" {
		backend = "software"
	}
	m.mediaMu.Lock()
	defer m.mediaMu.Unlock()
	return Go2RTCHardwareResult{Backend: backend, Verified: backend == "software" || m.hardwareVerified, VerifiedAt: m.hardwareVerifiedAt}
}

func (m *Go2RTCManager) hardwareCache(cfg config.Go2RTCConfig) (string, string) {
	m.mu.RLock()
	dir, host := m.dataDir, m.docker.Host
	m.mu.RUnlock()
	hash := sha256.Sum256([]byte(strings.Join([]string{go2RTCHardwareKey(cfg.Hardware), Go2RTCImageFor(cfg), host, cfg.URL, fmt.Sprint(cfg.APIHostPort), dir}, "\x00")))
	return filepath.Join(dir, "go2rtc", "hardware.json"), hex.EncodeToString(hash[:])
}
func (m *Go2RTCManager) saveHardwareVerification(path, key, at string) {
	data, _ := json.Marshal(map[string]string{"key": key, "verified_at": at})
	if os.MkdirAll(filepath.Dir(path), 0755) == nil {
		if err := config.WriteFileAtomic(path, data, 0600); err != nil {
			m.logger.Warn("[go2rtc] Hardware verification cache could not be saved")
		}
	}
}
func (m *Go2RTCManager) loadHardwareVerification() {
	cfg := m.Config()
	path, key := m.hardwareCache(cfg)
	info, err := os.Stat(path)
	if err != nil || info.Size() > 4096 {
		return
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return
	}
	var record map[string]string
	if json.Unmarshal(data, &record) != nil || record["key"] != key {
		return
	}
	if _, err := time.Parse(time.RFC3339, record["verified_at"]); err != nil {
		return
	}
	m.mediaMu.Lock()
	if m.hardwareKey == key {
		m.hardwareVerified = true
		m.hardwareVerifiedAt = record["verified_at"]
	}
	m.mediaMu.Unlock()
}

func (m *Go2RTCManager) clearHardwareVerification(path string) {
	_ = os.Remove(path)
}
