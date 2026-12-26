package svggen

import (
	"context"
	"errors"
	"fmt"
	"image"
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
	mediumContextFreeMiB = 5500
	longContextFreeMiB   = 8192
	runtimeStopTimeout   = 10 * time.Second
)

type Device struct {
	Backend   string `json:"backend"`
	Name      string `json:"name"`
	TotalMiB  int    `json:"total_mib"`
	FreeMiB   int    `json:"free_mib"`
	id        string
	ambiguous bool
	visible   int
}

var (
	devicePattern       = regexp.MustCompile(`(?m)^\s*((?:CUDA|Vulkan)[0-9]+): ([^\r\n]+) \(([0-9]+) MiB, ([0-9]+) MiB free\)\r?$`)
	vulkanMemoryPattern = regexp.MustCompile(`(?m)\bggml_vulkan: ([0-9]+) = ([^\r\n]+) \| uma: ([01]) \|`)
	offloadPattern      = regexp.MustCompile(`offloaded ([0-9]+)/([0-9]+) layers to GPU`)
)

// SingleAdapter permits controllers without a stable device ID only when
// the runtime listed exactly one GPU, including shared-memory adapters.
func (d Device) SingleAdapter() bool { return d.visible == 1 }

// MatchesAdapter deliberately ignores local ordinals. Vulkan can renumber a
// device when visibility is restricted, and duplicate marketing names are unsafe.
func (d Device) MatchesAdapter(name string) bool {
	return !d.ambiguous && adapterName(name) != "" && adapterName(name) == adapterName(d.Name)
}

func adapterName(name string) string {
	name = strings.ToLower(strings.TrimSpace(name))
	return strings.Join(strings.Fields(strings.NewReplacer("(tm)", "", "(r)", "", "®", "", "™", "").Replace(name)), " ")
}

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
	visible := 0
	names := map[string]int{}
	for _, match := range devicePattern.FindAllStringSubmatch(output, -1) {
		id := match[1]
		if !strings.HasPrefix(strings.ToLower(id), backend) {
			continue
		}
		visible++
		names[adapterName(match[2])]++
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
	best.visible = visible
	best.ambiguous = names[adapterName(best.Name)] > 1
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

// LocalAMDDevice checks a Docker-probed PCI identity against a single local
// render node. Never infer adapter identity from a Vulkan ordinal or use GTT
// as physical headroom. Unknown topologies cannot authorize speech parking.
func LocalAMDDevice(pci, name string) (Device, bool) {
	return localAMDDevice("/sys/class/drm", pci, name)
}

func localAMDDevice(root, pci, name string) (Device, bool) {
	if pci == "" || strings.TrimSpace(name) == "" {
		return Device{}, false
	}
	nodes, err := filepath.Glob(filepath.Join(root, "renderD*"))
	if err != nil || len(nodes) != 1 {
		return Device{}, false
	}
	event, err := os.ReadFile(filepath.Join(nodes[0], "device", "uevent"))
	if err != nil || !slices.Contains(strings.Fields(string(event)), "PCI_SLOT_NAME="+pci) {
		return Device{}, false
	}
	total, free := reservedAMDVRAM(root)
	return Device{Backend: "vulkan", Name: name, TotalMiB: total, FreeMiB: free, visible: 1}, total > 0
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

func probeRuntime(ctx context.Context, dataDir string, download func(onnxrt.DownloadStatus), step func(string, string), waiting func(Device)) (llamacpp.SVGRuntime, Device, error) {
	return probeRuntimeWith(ctx, dataDir, download, step, waiting, llamacpp.SVGServer, probeGPU)
}

type runtimeResolver func(ctx context.Context, dataDir, backend string, download func(onnxrt.DownloadStatus)) (llamacpp.SVGRuntime, error)

type gpuProber func(ctx context.Context, exe llamacpp.SVGRuntime, backend string) (Device, error)

// cachingResolver remembers every runtime that opened successfully. A backend that failed
// to open (for example a CUDA card without enough free memory yet) is tried again on the
// next call. The result is for one conversion and must not be shared between them.
func cachingResolver(next runtimeResolver) runtimeResolver {
	verified := map[string]llamacpp.SVGRuntime{}
	return func(ctx context.Context, dataDir, backend string, download func(onnxrt.DownloadStatus)) (llamacpp.SVGRuntime, error) {
		if known, ok := verified[backend]; ok {
			return known, nil
		}
		opened, err := next(ctx, dataDir, backend, download)
		if err == nil {
			verified[backend] = opened
		}
		return opened, err
	}
}

func probeRuntimeWith(ctx context.Context, dataDir string, download func(onnxrt.DownloadStatus), step func(string, string), waiting func(Device), resolve runtimeResolver, probeDevice gpuProber) (llamacpp.SVGRuntime, Device, error) {
	var seen Device
	var candidate llamacpp.SVGRuntime
	reason := runtimeSetupFailure{phase: setupRuntime, err: llamacpp.ErrPreparedRuntime}
	for _, backend := range []string{"cuda", "vulkan"} {
		if step != nil {
			step(setupRuntime, backend)
		}
		exe, err := resolve(ctx, dataDir, backend, download)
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
		device, err := probeDevice(ctx, exe, backend)
		if err == nil {
			return exe, device, nil
		}
		var stopping *runtimeStopping
		if errors.As(err, &stopping) || ctx.Err() != nil {
			return llamacpp.SVGRuntime{}, seen, &runtimeSetupFailure{setupGPU, backend, err}
		}
		if seen.id == "" || device.TotalMiB > seen.TotalMiB {
			seen, candidate = device, exe
			reason = runtimeSetupFailure{setupGPU, backend, err}
		}
	}
	// Prefer any immediately usable backend before waiting for a busy one.
	if waiting != nil && errors.Is(reason.err, ErrVRAMBusy) {
		seen, reason.err = waitForVRAM(ctx, seen, waiting, func() (Device, error) {
			return probeDevice(ctx, candidate, reason.backend)
		})
		if reason.err == nil {
			return candidate, seen, nil
		}
	}
	return llamacpp.SVGRuntime{}, seen, &reason
}

func probeGPU(ctx context.Context, exe llamacpp.SVGRuntime, backend string) (Device, error) {
	probe, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	log := llamacpp.NewLogBuffer(32 << 10)
	cmd := runtimeCommand(probe, exe, "--verbose", "--list-devices")
	cmd.Stdout, cmd.Stderr = log, log
	child, err := llamacpp.StartChild(cmd)
	if err != nil {
		if probe.Err() != nil {
			return Device{}, probe.Err()
		}
		return Device{}, fmt.Errorf("%w: %w", ErrRuntime, err)
	}
	select {
	case <-child.Done():
		if probe.Err() != nil {
			return Device{}, probe.Err()
		}
		if cmd.ProcessState == nil || !cmd.ProcessState.Success() {
			return Device{}, ErrRuntime
		}
	case <-probe.Done():
		return Device{}, stopRuntime(child.Done(), child.Kill, probe.Err())
	}
	drmRoot := ""
	if runtime.GOOS == "linux" && backend == "vulkan" {
		drmRoot = "/sys/class/drm"
	}
	return availableDevice(log.String(), backend, drmRoot)
}

// Driver accounting can lag behind a model unload. Recheck the already
// verified runtime, with fewer probes as the wait grows.
func waitForVRAM(ctx context.Context, device Device, waiting func(Device), probe func() (Device, error)) (Device, error) {
	until := time.Now().Add(30 * time.Second)
	for delay := time.Second; ; delay = min(delay*2, 5*time.Second) {
		waiting(device)
		select {
		case <-ctx.Done():
			return device, ctx.Err()
		case <-time.After(min(delay, time.Until(until))):
		}
		next, err := probe()
		if !errors.Is(err, ErrVRAMBusy) || !time.Now().Before(until) {
			return next, err
		}
		device = next
	}
}

type runner func(ctx context.Context, dataDir string, png []byte, area image.Rectangle, update func(string, Device)) (string, error)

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
	// With the pinned decoder, another 8192 tokens cost 480 MiB of KV
	// cache. Leave room for scratch buffers and driver allocations.
	if freeMiB >= mediumContextFreeMiB {
		return 24576, 22000
	}
	return 16384, 14000
}

// GPUAdmission may reprobe and free managed VRAM after the image and model files
// have been checked. The conversion slot owns the returned release callback.
type GPUAdmission func(context.Context, func(context.Context) (Device, error), func(string, Device)) (func(), error)

func runLocal(ctx context.Context, dataDir string, png []byte, update func(string, Device), options ConversionOptions, saveRelease func(func())) (string, error) {
	root := modelRoot(dataDir)
	if err := verifyModelAssets(ctx, root); err != nil {
		return "", err
	}
	var exe llamacpp.SVGRuntime
	var device Device
	// Managed admission owns its wait and re-probes after each parked worker.
	// Only an unmanaged conversion should wait inside the probe itself.
	var waiting func(Device)
	if options.AdmitGPU == nil {
		waiting = func(device Device) { update(setupWaitingVRAM, device) }
	}
	// Opening a package hashes its archive and every extracted file. Do that once per
	// conversion: a re-probe while memory is being freed reuses the verified runtime.
	resolve := cachingResolver(llamacpp.SVGServer)
	probe := func(ctx context.Context) (Device, error) {
		var probeErr error
		exe, device, probeErr = probeRuntimeWith(ctx, dataDir, nil, nil, waiting, resolve, probeGPU)
		return device, probeErr
	}
	var release func()
	var err error
	if options.AdmitGPU == nil {
		_, err = probe(ctx)
	} else {
		release, err = options.AdmitGPU(ctx, probe, update)
		saveRelease(release)
	}
	if err != nil {
		return "", err
	}
	update("starting", device)
	job := modelJob{exe: exe, device: device, root: root, png: png, update: update, preview: options.Preview}
	return runWithLimits(ctx, device.FreeMiB, job.generate)
}

// verifyModelAssets hashes both model files at once and stops the other hash as soon as
// one of them fails or ctx ends.
func verifyModelAssets(ctx context.Context, root string) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	for _, asset := range modelAssets {
		info, err := os.Lstat(filepath.Join(root, asset.FileName))
		if err != nil || !info.Mode().IsRegular() {
			return ErrModel
		}
	}
	verify, cancel := context.WithCancel(ctx)
	defer cancel()
	results := make(chan bool, len(modelAssets))
	for _, asset := range modelAssets {
		go func() {
			ok := onnxrt.FileMatchesContext(verify, filepath.Join(root, asset.FileName), asset.Size, asset.SHA256)
			if !ok {
				cancel()
			}
			results <- ok
		}()
	}
	failed := false
	for range modelAssets {
		if !<-results {
			failed = true
		}
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	if failed {
		return ErrModel
	}
	return nil
}

// Retry a larger context only on allocation failure, after its process
// has exited and before the model has emitted any output.
func runWithLimits(ctx context.Context, freeMiB int, run func(context.Context, int, int, func()) (string, error)) (string, error) {
	emitted := false
	markOutput := func() { emitted = true }
	size, tokens := generationLimits(freeMiB)
	raw, err := run(ctx, size, tokens, markOutput)
	var stopping *runtimeStopping
	if freeMiB >= mediumContextFreeMiB && !emitted && ctx.Err() == nil &&
		errors.Is(err, ErrVRAMBusy) && !errors.As(err, &stopping) {
		size, tokens = generationLimits(llamacpp.SVGMinimumFreeMiB)
		return run(ctx, size, tokens, markOutput)
	}
	return raw, err
}

type modelJob struct {
	exe       llamacpp.SVGRuntime
	device    Device
	root      string
	png       []byte
	update    func(string, Device)
	preview   func(string)
	extraArgs []string // flag experiments of the opt-in GPU benchmark; empty in production
}

// svgThreads sizes the CPU helper threads: half of the logical processors, 1 to 8. The
// decoder and projector run on the GPU, so more threads would only compete with the host.
func svgThreads(cpus int) int { return min(max(cpus/2, 1), 8) }

func serverArgs(root, portText string, device Device, contextSize int, extra ...string) []string {
	threads := strconv.Itoa(svgThreads(runtime.NumCPU()))
	args := []string{
		"--host", "127.0.0.1", "--port", portText, "--no-ui", "--no-slots", "--verbosity", "5",
		"--model", filepath.Join(root, modelAssets[0].FileName),
		"--mmproj", filepath.Join(root, modelAssets[1].FileName),
		"--device", device.id, "--mmproj-device", device.id, "--n-gpu-layers", "999", "--split-mode", "none",
		"--parallel", "1", "--ctx-size", strconv.Itoa(contextSize), "--fit", "off", "--flash-attn", "on",
		"--no-context-shift", "--threads", threads, "--threads-batch", threads,
	}
	return append(args, extra...)
}

func (job modelJob) generate(ctx context.Context, contextSize, outputTokens int, markOutput func()) (raw string, err error) {
	device := job.device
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
	args := serverArgs(job.root, portText, device, contextSize, job.extraArgs...)
	cmd := runtimeCommand(ctx, job.exe, args...)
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
	if err := waitReady(ctx, client, baseURL, child.Done(), func() bool { return gpuOffloaded(log.String(), device.id) }); err != nil {
		return "", runtimeError(ctx, device.Backend, log.String(), err)
	}
	if !gpuOffloaded(log.String(), device.id) {
		return "", ErrNoGPU
	}
	job.update("generating", device)
	raw, err = complete(ctx, client, baseURL, key, job.png, outputTokens, func(partial string) {
		markOutput()
		if job.preview != nil {
			job.preview(partial)
		}
	})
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

// waitReady polls /health right away and then every 50 ms. The offload report is written
// just around the first healthy answer, so ready is given a short grace window to show it
// instead of a fixed sleep; a missing report is left for the caller's GPU check.
func waitReady(ctx context.Context, client *http.Client, endpoint string, done <-chan struct{}, ready func() bool) error {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Minute)
	defer cancel()
	healthy := func() bool {
		probe, end := context.WithTimeout(ctx, time.Second)
		defer end()
		req, _ := http.NewRequestWithContext(probe, http.MethodGet, endpoint+"/health", nil)
		res, err := client.Do(req)
		if err != nil {
			return false
		}
		_ = res.Body.Close()
		return res.StatusCode == http.StatusOK
	}
	tick := time.NewTicker(50 * time.Millisecond)
	defer tick.Stop()
	for !healthy() {
		select {
		case <-ctx.Done():
			return ErrRuntime
		case <-done:
			return ErrRuntime
		case <-tick.C:
		}
	}
	if ready == nil || ready() {
		return nil
	}
	grace := time.NewTimer(300 * time.Millisecond)
	defer grace.Stop()
	poll := time.NewTicker(20 * time.Millisecond)
	defer poll.Stop()
	for {
		select {
		case <-ctx.Done():
			return ErrRuntime
		case <-done:
			return ErrRuntime
		case <-grace.C:
			return nil
		case <-poll.C:
			if ready() {
				return nil
			}
		}
	}
}
