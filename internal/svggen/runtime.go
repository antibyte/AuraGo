package svggen

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"time"

	"aurago/internal/llamacpp"
	"aurago/internal/onnxrt"
	"aurago/internal/security"
)

var (
	ErrNoGPU       = errors.New("gpu_unavailable")
	ErrVRAM        = errors.New("vram_low")
	ErrVRAMBusy    = errors.New("vram_busy")
	ErrRuntime     = errors.New("runtime_failed")
	ErrOutputLimit = errors.New("output_limit")
	ErrModel       = errors.New("model_missing")
)

const (
	longContextFreeMiB = 8192
	runtimeStopTimeout = 10 * time.Second
)

type Device struct {
	Backend  string `json:"backend"`
	Name     string `json:"name"`
	TotalMiB int    `json:"total_mib"`
	FreeMiB  int    `json:"free_mib"`
	id       string
}

var (
	devicePattern       = regexp.MustCompile(`(?m)^\s*((?:CUDA|Vulkan)[0-9]+): ([^\r\n]+) \(([0-9]+) MiB, ([0-9]+) MiB free\)\r?$`)
	vulkanMemoryPattern = regexp.MustCompile(`(?m)\bggml_vulkan: ([0-9]+) = ([^\r\n]+) \| uma: ([01]) \|`)
	offloadPattern      = regexp.MustCompile(`offloaded ([0-9]+)/([0-9]+) layers to GPU`)
)

func availableDevice(output, backend, drmRoot string) (Device, error) {
	vulkanDedicated := make(map[string]bool)
	vulkanRADV := make(map[string]bool)
	for _, match := range vulkanMemoryPattern.FindAllStringSubmatch(output, -1) {
		id := "Vulkan" + match[1]
		vulkanDedicated[id] = match[3] == "0"
		if strings.HasSuffix(match[2], " (radv)") {
			vulkanRADV[id] = true
		}
	}
	var best Device
	for _, match := range devicePattern.FindAllStringSubmatch(output, -1) {
		id := match[1]
		if !strings.HasPrefix(strings.ToLower(id), backend) {
			continue
		}
		total, errTotal := strconv.Atoi(match[3])
		free, errFree := strconv.Atoi(match[4])
		if errTotal != nil || errFree != nil || free > total || total <= 0 {
			continue
		}
		if backend == "vulkan" && !vulkanDedicated[id] {
			// llama.cpp sums all memory heaps for integrated GPUs. A unique RADV
			// device can use the AMD kernel driver's reserved VRAM instead.
			if len(vulkanRADV) != 1 || !vulkanRADV[id] {
				continue
			}
			reserved, available := reservedAMDVRAM(drmRoot)
			if reserved == 0 {
				continue
			}
			total = min(total, reserved)
			free = min(free, available, total)
		}
		device := Device{Backend: backend, id: id, Name: strings.TrimSpace(match[2]), TotalMiB: total, FreeMiB: free}
		if best.id == "" || total >= llamacpp.SVGMinimumVRAMMiB && (best.TotalMiB < llamacpp.SVGMinimumVRAMMiB || free > best.FreeMiB) ||
			total < llamacpp.SVGMinimumVRAMMiB && best.TotalMiB < llamacpp.SVGMinimumVRAMMiB && total > best.TotalMiB {
			best = device
		}
	}
	if best.id == "" {
		return best, ErrNoGPU
	}
	if best.TotalMiB < llamacpp.SVGMinimumVRAMMiB {
		return best, ErrVRAM
	}
	if best.FreeMiB < llamacpp.SVGMinimumFreeMiB {
		return best, ErrVRAMBusy
	}
	return best, nil
}

// reservedAMDVRAM reads the VRAM of an unambiguous AMD render device from
// Linux DRM sysfs. GTT and other shared memory are outside this reservation.
func reservedAMDVRAM(drmRoot string) (totalMiB, freeMiB int) {
	if drmRoot == "" {
		return 0, 0
	}
	nodes, err := os.ReadDir(drmRoot)
	if err != nil {
		return 0, 0
	}
	var deviceDir string
	for _, node := range nodes {
		if !strings.HasPrefix(node.Name(), "renderD") {
			continue
		}
		candidate := filepath.Join(drmRoot, node.Name(), "device")
		vendor, err := os.ReadFile(filepath.Join(candidate, "vendor"))
		if err != nil {
			return 0, 0
		}
		if strings.TrimSpace(string(vendor)) != "0x1002" {
			continue
		}
		if deviceDir != "" {
			return 0, 0
		}
		deviceDir = candidate
	}
	if deviceDir == "" {
		return 0, 0
	}
	totalBytes, totalReadErr := os.ReadFile(filepath.Join(deviceDir, "mem_info_vram_total"))
	usedBytes, usedReadErr := os.ReadFile(filepath.Join(deviceDir, "mem_info_vram_used"))
	total, totalParseErr := strconv.ParseInt(strings.TrimSpace(string(totalBytes)), 10, 64)
	used, usedParseErr := strconv.ParseInt(strings.TrimSpace(string(usedBytes)), 10, 64)
	if totalReadErr != nil || usedReadErr != nil || totalParseErr != nil || usedParseErr != nil || total <= 0 || used < 0 {
		return 0, 0
	}
	return int(total >> 20), int(max(0, total-used) >> 20)
}

func gpuOffloaded(log, device string) bool {
	match := offloadPattern.FindStringSubmatch(log)
	return len(match) == 3 && match[1] != "0" && match[1] == match[2] &&
		strings.Contains(log, "using "+device+" backend")
}

func runtimeCommand(ctx context.Context, runtime llamacpp.SVGRuntime, args ...string) *exec.Cmd {
	cmd := exec.CommandContext(ctx, runtime.Path, args...)
	root := filepath.Dir(runtime.Path)
	cmd.Dir = root
	onnxrt.ConfigureWorkerCommand(cmd, root, runtime.LibraryDir)
	cmd.Env = slices.DeleteFunc(cmd.Env, func(value string) bool {
		name, _, _ := strings.Cut(value, "=")
		name = strings.ToUpper(name)
		return strings.HasPrefix(name, "LLAMA_") || strings.HasPrefix(name, "GGML_") ||
			strings.HasPrefix(name, "MTMD_") || strings.HasPrefix(name, "VK_")
	})
	if runtime.CUDADevice != "" {
		cmd.Env = append(cmd.Env, "CUDA_VISIBLE_DEVICES="+runtime.CUDADevice)
	}
	return cmd
}

func probeRuntime(ctx context.Context, dataDir string, download func(onnxrt.DownloadStatus), step func(string, string)) (llamacpp.SVGRuntime, Device, error) {
	var seen Device
	reason := runtimeSetupFailure{phase: setupRuntime, err: llamacpp.ErrPreparedRuntime}
	for _, backend := range []string{"cuda", "vulkan"} {
		if step != nil {
			step(setupRuntime, backend)
		}
		exe, err := llamacpp.SVGServer(ctx, dataDir, backend, download)
		if ctx.Err() != nil {
			return llamacpp.SVGRuntime{}, seen, &runtimeSetupFailure{setupRuntime, backend, ctx.Err()}
		}
		if err != nil {
			if reason.phase == setupRuntime && !errors.Is(err, llamacpp.ErrPreparedRuntime) &&
				(errors.Is(reason.err, llamacpp.ErrPreparedRuntime) || !errors.Is(err, llamacpp.ErrSVGPackageMissing)) {
				reason = runtimeSetupFailure{setupRuntime, backend, err}
			}
			continue
		}
		if step != nil {
			step(setupGPU, backend)
		}
		probe, cancel := context.WithTimeout(ctx, 10*time.Second)
		log := llamacpp.NewLogBuffer(32 << 10)
		cmd := runtimeCommand(probe, exe, "--verbose", "--list-devices")
		cmd.Stdout, cmd.Stderr = log, log
		if child, launchErr := llamacpp.StartChild(cmd); launchErr != nil {
			err = fmt.Errorf("%w: %w", ErrRuntime, launchErr)
		} else {
			select {
			case <-child.Done():
				if cmd.ProcessState == nil || !cmd.ProcessState.Success() {
					err = ErrRuntime
				}
			case <-probe.Done():
				err = stopRuntime(child.Done(), child.Kill, probe.Err())
			}
		}
		var stopping *runtimeStopping
		if !errors.As(err, &stopping) && probe.Err() != nil {
			err = probe.Err()
		}
		cancel()
		if errors.As(err, &stopping) {
			return llamacpp.SVGRuntime{}, seen, &runtimeSetupFailure{setupGPU, backend, err}
		}
		if ctx.Err() != nil {
			return llamacpp.SVGRuntime{}, seen, &runtimeSetupFailure{setupGPU, backend, ctx.Err()}
		}
		if err != nil {
			if seen.id == "" {
				reason = runtimeSetupFailure{setupGPU, backend, err}
			}
			continue
		}
		drmRoot := ""
		if runtime.GOOS == "linux" && backend == "vulkan" {
			drmRoot = "/sys/class/drm"
		}
		device, err := availableDevice(log.String(), backend, drmRoot)
		if err == nil {
			return exe, device, nil
		}
		if seen.id == "" || device.TotalMiB > seen.TotalMiB {
			seen = device
			reason = runtimeSetupFailure{setupGPU, backend, err}
		}
	}
	return llamacpp.SVGRuntime{}, seen, &reason
}

type runner func(ctx context.Context, dataDir string, png []byte, update func(string, Device)) (string, error)

type runtimeStopping struct {
	cause error
	done  <-chan struct{}
}

func (e *runtimeStopping) Error() string { return "llama-server did not exit: " + e.cause.Error() }
func (e *runtimeStopping) Unwrap() error { return e.cause }

func stopRuntime(done <-chan struct{}, kill func() error, err error) error {
	go func() { _ = kill() }()
	select {
	case <-done:
		return err
	case <-time.After(runtimeStopTimeout):
		if err == nil {
			err = ErrRuntime
		}
		return &runtimeStopping{cause: err, done: done}
	}
}

func generationLimits(freeMiB int) (contextSize, outputTokens int) {
	if freeMiB >= longContextFreeMiB {
		return 32768, 30000
	}
	return 16384, 14000
}

func runLocal(ctx context.Context, dataDir string, png []byte, update func(string, Device)) (raw string, err error) {
	exe, device, err := probeRuntime(ctx, dataDir, nil, nil)
	update("starting", device)
	if err != nil {
		return "", err
	}
	root := modelRoot(dataDir)
	for _, asset := range modelAssets {
		if ctx.Err() != nil {
			return "", ctx.Err()
		}
		name := filepath.Join(root, asset.FileName)
		info, err := os.Lstat(name)
		if err != nil || !info.Mode().IsRegular() || !onnxrt.FileMatches(name, asset.Size, asset.SHA256) {
			return "", ErrModel
		}
	}
	if ctx.Err() != nil {
		return "", ctx.Err()
	}

	port, err := llamacpp.LoopbackPort()
	if err != nil {
		return "", ErrRuntime
	}
	key, err := llamacpp.RandomAPIKey()
	if err != nil {
		return "", ErrRuntime
	}
	releaseKey := security.RegisterScopedSensitiveExact(key)
	defer releaseKey()
	log := llamacpp.NewLogBuffer(256 << 10)
	portText := strconv.Itoa(port)
	contextSize, outputTokens := generationLimits(device.FreeMiB)
	args := []string{
		"--host", "127.0.0.1", "--port", portText, "--no-ui", "--no-slots", "--verbosity", "5",
		"--model", filepath.Join(root, modelAssets[0].FileName),
		"--mmproj", filepath.Join(root, modelAssets[1].FileName),
		"--device", device.id, "--mmproj-device", device.id, "--n-gpu-layers", "999",
		"--parallel", "1", "--ctx-size", strconv.Itoa(contextSize), "--fit", "off", "--flash-attn", "on",
		"--no-context-shift",
	}
	cmd := runtimeCommand(ctx, exe, args...)
	cmd.Env = append(cmd.Env, "LLAMA_API_KEY="+key)
	cmd.Stdout, cmd.Stderr = log, log
	child, err := llamacpp.StartChild(cmd)
	if err != nil {
		return "", ErrRuntime
	}
	defer func() {
		err = stopRuntime(child.Done(), child.Kill, err)
		if err != nil {
			raw = ""
		}
	}()
	client := &http.Client{
		Transport:     &http.Transport{DisableKeepAlives: true},
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
	baseURL := "http://127.0.0.1:" + portText
	if err := waitReady(ctx, client, baseURL, child.Done()); err != nil {
		return "", runtimeError(ctx, device.Backend, log.String(), err)
	}
	if !gpuOffloaded(log.String(), device.id) {
		return "", ErrNoGPU
	}
	update("generating", device)
	raw, err = complete(ctx, client, baseURL, key, png, outputTokens)
	if err != nil {
		return "", runtimeError(ctx, device.Backend, log.String(), err)
	}
	return raw, nil
}

func runtimeError(ctx context.Context, backend, log string, err error) error {
	if ctx.Err() != nil {
		return ctx.Err()
	}
	lower := strings.ToLower(log)
	if strings.Contains(lower, "out of memory") || strings.Contains(lower, "failed to allocate") ||
		strings.Contains(lower, "erroroutofdevicememory") {
		return &runtimeSetupFailure{setupGPU, backend, ErrVRAMBusy}
	}
	return err
}

func waitReady(ctx context.Context, client *http.Client, endpoint string, done <-chan struct{}) error {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Minute)
	defer cancel()
	tick := time.NewTicker(250 * time.Millisecond)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return ErrRuntime
		case <-done:
			return ErrRuntime
		case <-tick.C:
			probe, end := context.WithTimeout(ctx, time.Second)
			req, _ := http.NewRequestWithContext(probe, http.MethodGet, endpoint+"/health", nil)
			res, err := client.Do(req)
			if err == nil {
				_ = res.Body.Close()
			}
			end()
			if err == nil && res.StatusCode == http.StatusOK {
				grace := time.NewTimer(300 * time.Millisecond)
				defer grace.Stop()
				select {
				case <-grace.C:
					return nil
				case <-done:
					return ErrRuntime
				case <-ctx.Done():
					return ErrRuntime
				}
			}
		}
	}
}

func complete(ctx context.Context, client *http.Client, endpoint, key string, png []byte, outputTokens int) (string, error) {
	var props struct {
		Marker string `json:"media_marker"`
	}
	if err := llamaJSON(ctx, client, http.MethodGet, endpoint+"/props", key, nil, 1<<20, &props); err != nil {
		return "", err
	}
	if !strings.HasPrefix(props.Marker, "<__media") || !strings.HasSuffix(props.Marker, "__>") || len(props.Marker) > 128 {
		return "", ErrRuntime
	}
	body := map[string]any{
		"prompt": map[string]any{
			"prompt_string":   props.Marker + " SVG:",
			"multimodal_data": []string{base64.StdEncoding.EncodeToString(png)},
		},
		"temperature": 0, "n_predict": outputTokens, "cache_prompt": false, "stream": false,
		"stop": []string{"</svg>"},
	}
	var result struct {
		Content  string `json:"content"`
		StopType string `json:"stop_type"`
		StopWord string `json:"stopping_word"`
	}
	if err := llamaJSON(ctx, client, http.MethodPost, endpoint+"/completion", key, body, 8<<20, &result); err != nil {
		return "", err
	}
	if result.StopType == "limit" {
		return "", ErrOutputLimit
	}
	// The native completion endpoint removes the matched stop word.
	if result.StopType == "word" && result.StopWord == "</svg>" {
		result.Content += result.StopWord
	}
	return result.Content, nil
}

func llamaJSON(ctx context.Context, client *http.Client, method, url, key string, body any, limit int64, result any) error {
	var input io.Reader
	if body != nil {
		data, err := json.Marshal(body)
		if err != nil {
			return ErrRuntime
		}
		input = bytes.NewReader(data)
	}
	req, err := http.NewRequestWithContext(ctx, method, url, input)
	if err != nil {
		return ErrRuntime
	}
	req.Header.Set("Authorization", "Bearer "+key)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := client.Do(req)
	if err != nil {
		return ErrRuntime
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("%w: HTTP %d", ErrRuntime, res.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(res.Body, limit+1))
	if err != nil || int64(len(data)) > limit || json.Unmarshal(data, result) != nil {
		return ErrRuntime
	}
	return nil
}
