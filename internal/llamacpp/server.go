package llamacpp

import (
	"crypto/rand"
	"encoding/base64"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
)

// FindServer locates the llama-server executable below a runtime root.
func FindServer(root string) (string, error) {
	expected := "llama-server"
	if filepath.Separator == '\\' {
		expected += ".exe"
	}
	var result string
	err := filepath.WalkDir(root, func(path string, entry os.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if !entry.IsDir() && strings.EqualFold(entry.Name(), expected) {
			result = path
			return filepath.SkipAll
		}
		return nil
	})
	if err != nil {
		return "", fmt.Errorf("scan llama.cpp runtime: %w", err)
	}
	if result == "" {
		return "", fmt.Errorf("%s not found below %s", expected, root)
	}
	return result, nil
}

var (
	offloadedCountRe = regexp.MustCompile(`offloaded\s+(\d+)`)
	usingDeviceRe    = regexp.MustCompile(`using device(?:\s*[:=]?\s*([a-z0-9._-]+))?`)
)

// GPUVerified reports whether server logs show the backend in use with layers offloaded.
func GPUVerified(backend, logs string) bool {
	lower := strings.ToLower(logs)
	backendEvidence := strings.Contains(lower, strings.ToLower(backend))
	if backend == "metal" {
		backendEvidence = strings.Contains(lower, "metal")
	}
	if !backendEvidence {
		return false
	}
	offloadMatches := offloadedCountRe.FindAllStringSubmatch(lower, -1)
	positiveOffload := false
	for _, m := range offloadMatches {
		if n, err := strconv.Atoi(m[1]); err == nil && n > 0 {
			positiveOffload = true
			break
		}
	}
	if len(offloadMatches) > 0 && !positiveOffload {
		return false
	}
	deviceGPU := false
	for _, m := range usingDeviceRe.FindAllStringSubmatch(lower, -1) {
		if m[1] != "" && m[1] != "cpu" {
			deviceGPU = true
			break
		}
	}
	return positiveOffload || deviceGPU || strings.Contains(lower, "gpu layers")
}

// LoopbackPort reserves a free 127.0.0.1 TCP port.
func LoopbackPort() (int, error) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return 0, fmt.Errorf("reserve llama-server loopback port: %w", err)
	}
	defer listener.Close()
	address, ok := listener.Addr().(*net.TCPAddr)
	if !ok {
		return 0, fmt.Errorf("loopback listener did not return a TCP address")
	}
	return address.Port, nil
}

// RandomAPIKey returns a fresh URL-safe key for one llama-server process.
func RandomAPIKey() (string, error) {
	data := make([]byte, 32)
	if _, err := rand.Read(data); err != nil {
		return "", fmt.Errorf("generate llama-server API key: %w", err)
	}
	return base64.RawURLEncoding.EncodeToString(data), nil
}
